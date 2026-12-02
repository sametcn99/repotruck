import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import type { AgentsMdGist, AgentsMdTemplateBlock } from "./agentsMd.ts";
import { type EnvLike, type RepotruckConfig, writeAgentsMd } from "./config.ts";
import { writeFileAtomic } from "./fsUtils.ts";
import { GistGit } from "./gistGit.ts";
import { workspaceStatePath } from "./workspaceState.ts";
import { findLinkedWorktrees, inspectGitDotEntry } from "./worktree.ts";

export function agentsRecoveryPath(root: string, env?: EnvLike) {
  return workspaceStatePath(root, "pending-agents.json", env);
}

export async function prepareAgentsUpdate(root: string, env?: EnvLike) {
  const file = agentsRecoveryPath(root, env);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFileAtomic(file, '{"version":1}\n');
}

export function workspaceGistIndex(
  root: string,
  gists: RepotruckConfig["gists"],
  env?: EnvLike,
): AgentsMdGist[] {
  const git = new GistGit(root, undefined, undefined, env);
  const ids = new Set(gists?.map(({ id }) => id));
  return [...ids].map((id) => {
    let relativePath: string | null = null;
    try {
      const directory = git.checkoutPath(id);
      if (inspectGitDotEntry(directory).kind === "repo") {
        relativePath = path.relative(root, directory).split(path.sep).join("/");
      }
    } catch {
      // A path conflict or unsafe checkout stays listed without a directory link.
    }
    return { id, relativePath };
  });
}

export async function regenerateWorkspaceMap(
  root: string,
  config: RepotruckConfig,
  template?: AgentsMdTemplateBlock | null,
  env?: EnvLike,
) {
  const worktrees = await findLinkedWorktrees(root, 4).catch(() => []);
  await writeAgentsMd(
    root,
    config.repos,
    config.preset,
    config.lastSync,
    config.aliases,
    template,
    { pinned: config.pinned, worktrees, gists: workspaceGistIndex(root, config.gists, env) },
  );
  await rm(agentsRecoveryPath(root, env), { force: true });
}

export async function recoverWorkspaceMap(root: string, config: RepotruckConfig, env?: EnvLike) {
  if (existsSync(agentsRecoveryPath(root, env)))
    await regenerateWorkspaceMap(root, config, undefined, env);
}
