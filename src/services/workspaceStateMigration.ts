import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { firstErrorLine } from "./cloner.ts";
import type { EnvLike } from "./config.ts";
import { GIST_ID_PATTERN } from "./gistApi.ts";
import { GistGit } from "./gistGit.ts";
import { loadWorkspace } from "./workspace.ts";
import { withWorkspaceLock } from "./workspaceLock.ts";
import { workspacePath } from "./workspacePaths.ts";
import { prepareAgentsUpdate, regenerateWorkspaceMap } from "./workspaceRecovery.ts";
import { readWorkspaceConfig } from "./workspaceRegistry.ts";
import {
  cleanLegacyWorkspaceState,
  legacyStatePath,
  migrateWorkspaceState,
  removeEmptyDirectory,
  workspaceStatePath,
} from "./workspaceState.ts";

export async function migrateRegisteredWorkspace(root: string, env?: EnvLike) {
  await migrateWorkspaceState(root, env);
  const config = await loadWorkspace(root, undefined, env);
  const legacyGists = legacyStatePath(root, "gists", env);
  const git = new GistGit(root, undefined, undefined, env);
  const movedGists: string[] = [];
  const failures: string[] = [];
  if (legacyGists !== null && existsSync(legacyGists)) {
    const ids = readdirSync(legacyGists, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && GIST_ID_PATTERN.test(entry.name))
      .map((entry) => entry.name);
    if (ids.length > 0) await prepareAgentsUpdate(root, env);
    for (const id of ids) {
      try {
        if (await git.migrateLegacyCheckout(id)) movedGists.push(id);
      } catch (error) {
        failures.push(`Gist ${id}: ${firstErrorLine(error)}`);
      }
    }
    if (ids.length > 0) {
      await withWorkspaceLock(
        async () => {
          const current = (await readWorkspaceConfig(root, env)) ?? config;
          await regenerateWorkspaceMap(root, current, undefined, env);
        },
        { env },
      );
    }
  }

  // Legacy clone locks were stored alongside each Git destination.
  const parents = new Set([root, path.join(root, "gists")]);
  for (const repo of config.repos) {
    try {
      parents.add(path.dirname(workspacePath(root, repo.relativePath)));
    } catch (error) {
      failures.push(firstErrorLine(error));
    }
  }
  for (const parent of parents) {
    try {
      const lockDirectory = workspacePath(
        root,
        path.relative(root, path.join(parent, ".repotruck-locks")).split(path.sep).join("/"),
      );
      if (existsSync(lockDirectory)) removeEmptyDirectory(lockDirectory);
      if (existsSync(lockDirectory))
        failures.push(`Legacy clone locks preserved at ${lockDirectory}`);
    } catch (error) {
      failures.push(firstErrorLine(error));
    }
  }
  cleanLegacyWorkspaceState(root, env);
  const legacy = legacyStatePath(root, undefined, env);
  const remaining = legacy !== null && existsSync(legacy) ? readdirSync(legacy).sort() : [];
  return {
    root,
    stateDirectory: path.dirname(workspaceStatePath(root, "pending-agents.json", env)),
    movedGists,
    failures,
    remaining,
  };
}
