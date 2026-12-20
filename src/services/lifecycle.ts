import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { simpleGit } from "simple-git";
import { aheadBehindCount, createCloneLimiter, firstErrorLine } from "./cloner.ts";
import type { EnvLike, RepoInventoryEntry, RepotruckConfig } from "./config.ts";
import { repoKeyEquals } from "./fsUtils.ts";
import type { RemoteRepoHealth, RepoInfo } from "./github.ts";
import { collectDetailedGitStatus, type DetailedGitStatus } from "./gitState.ts";
import { resolveRepoRef } from "./launcher.ts";
import { moveDir } from "./mover.ts";
import { collectResume, type ResumeInfo } from "./resume.ts";
import { targetDirFor, toPosixRelative, updateWorkspace } from "./workspace.ts";
import { assertWorkspacePath, workspacePath } from "./workspacePaths.ts";
import { centralStorePath } from "./workspaceRegistry.ts";
import { workspaceStatePath } from "./workspaceState.ts";
import { inspectGitDotEntry, isLinkedWorktree, repositoryMoveProblem } from "./worktree.ts";

function notTrackedMessage(ref: string, env?: EnvLike): string {
  return `not tracked by repotruck: ${ref} (records: ${centralStorePath(env)})`;
}

export interface LifecycleResult {
  ok: boolean;
  message: string;
  lines?: string[];
  /** Set when the delete was parked in the trash dir (DeleteOptions.trash). */
  trashPath?: string;
}

export interface LifecycleGithub {
  getRepo(owner: string, name: string): Promise<RepoInfo>;
  archiveRepo(owner: string, name: string): Promise<RepoInfo>;
}

function entryKey(entry: RepoInventoryEntry): string {
  return `${entry.owner}/${entry.name}`;
}

export function removeInventoryEntry(
  config: RepotruckConfig,
  entry: RepoInventoryEntry,
): {
  repos: RepoInventoryEntry[];
  aliases: Record<string, string>;
  pinned?: string[];
  profiles?: Record<string, string[]>;
} {
  const repos = config.repos.filter((item) => !repoKeyEquals(item, entry.owner, entry.name));
  const aliases: Record<string, string> = {};
  for (const [alias, target] of Object.entries(config.aliases ?? {})) {
    if (target.toLowerCase() !== entry.relativePath.toLowerCase()) {
      aliases[alias] = target;
    }
  }
  const keyLower = entryKey(entry).toLowerCase();
  const pinned =
    config.pinned !== undefined
      ? config.pinned.filter((k) => k.toLowerCase() !== keyLower)
      : undefined;
  let profiles: Record<string, string[]> | undefined;
  if (config.profiles !== undefined) {
    profiles = {};
    for (const [name, list] of Object.entries(config.profiles)) {
      profiles[name] = list.filter((k) => k.toLowerCase() !== keyLower);
    }
  }
  return {
    repos,
    aliases,
    ...(pinned !== undefined ? { pinned } : {}),
    ...(profiles !== undefined ? { profiles } : {}),
  };
}

export async function forgetRepository(
  root: string,
  config: RepotruckConfig,
  ref: string,
  env?: EnvLike,
): Promise<LifecycleResult> {
  const match = resolveRepoRef(config, ref);
  if (match === null) {
    return { ok: false, message: notTrackedMessage(ref, env) };
  }
  await updateWorkspace(
    root,
    (current) => ({
      config: { ...current, ...removeInventoryEntry(current, match.entry) },
      result: undefined,
    }),
    env,
  );
  return {
    ok: true,
    message: `forgot ${entryKey(match.entry)} (kept on disk at ${match.entry.relativePath})`,
  };
}

function httpStatus(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : undefined;
}

export interface PruneOptions {
  dryRun?: boolean;
  concurrency?: number;
}

export async function pruneWorkspace(
  root: string,
  config: RepotruckConfig,
  github: LifecycleGithub,
  options: PruneOptions = {},
  env?: EnvLike,
): Promise<LifecycleResult> {
  const limit = createCloneLimiter(options.concurrency ?? 5);
  const results = await Promise.all(
    config.repos.map((entry) =>
      limit(async () => {
        try {
          await github.getRepo(entry.owner, entry.name);
          return { entry, state: "alive" as const };
        } catch (error) {
          if (httpStatus(error) === 404) {
            return { entry, state: "gone" as const };
          }
          return { entry, state: "unclear" as const, error: firstErrorLine(error) };
        }
      }),
    ),
  );
  const gone = results.filter((item) => item.state === "gone").map((item) => item.entry);
  const unclear = results.filter((item) => item.state === "unclear");
  if (gone.length === 0 && unclear.length === 0) {
    return {
      ok: true,
      message: `nothing to prune (${config.repos.length} tracked)`,
    };
  }
  const lines: string[] = [];
  if (unclear.length > 0) {
    lines.push(
      ...unclear.map(
        (item) => `[prune] ${entryKey(item.entry)} kept (${item.error}) \u2014 unclear answer`,
      ),
    );
  }
  if (gone.length === 0) {
    return {
      ok: false,
      message: `prune failed: ${entryKey(unclear[0]!.entry)} (${unclear[0]!.error}) \u2014 ${
        config.repos.length > 1 ? `${unclear.length} unclear answers, ` : ""
      }nothing untracked, inventory unchanged`,
      lines,
    };
  }
  if (options.dryRun === true) {
    lines.push(
      ...gone.map(
        (entry) =>
          `[prune] ${entryKey(entry)} (deleted or inaccessible on GitHub) -> would untrack`,
      ),
    );
    const summary = `${gone.length} of ${config.repos.length} tracked repositories would be pruned`;
    return {
      ok: unclear.length === 0,
      message:
        unclear.length > 0
          ? `${summary}; ${unclear.length} kept (unclear GitHub answers)`
          : summary,
      lines,
    };
  }
  await updateWorkspace(
    root,
    (current) => {
      let next = current;
      for (const entry of gone) {
        next = { ...next, ...removeInventoryEntry(next, entry) };
      }
      return { config: next, result: undefined };
    },
    env,
  );
  lines.push(...gone.map((entry) => `[prune] ${entryKey(entry)} untracked`));
  const prunedSummary = `pruned ${gone.length} of ${config.repos.length} tracked`;
  if (unclear.length > 0) {
    return {
      ok: false,
      message: `${prunedSummary}; ${unclear.length} kept with unclear answers (see lines)`,
      lines,
    };
  }
  return {
    ok: true,
    message: prunedSummary,
    lines,
  };
}

export interface DeleteOptions {
  yes?: boolean;
  rmImpl?: (target: string) => void;
  /**
   * Move the directory into the workspace trash in the application data directory,
   * so an accidental dashboard delete can be undone. The result carries the
   * trash path.
   */
  trash?: boolean;
}

/** Where dashboard deletes park directories before they are really gone. */
export function workspaceTrashDir(root: string, env?: EnvLike): string {
  return workspaceStatePath(root, "trash", env);
}

export async function deleteRepository(
  root: string,
  config: RepotruckConfig,
  ref: string,
  options: DeleteOptions = {},
  env?: EnvLike,
): Promise<LifecycleResult> {
  const match = resolveRepoRef(config, ref);
  if (match === null) {
    return { ok: false, message: notTrackedMessage(ref, env) };
  }
  const entry = match.entry;
  const segments = entry.relativePath.split("/").filter((segment) => segment.length > 0);
  const resolvedRoot = path.resolve(root);
  const absDir = segments.length > 0 ? path.join(resolvedRoot, ...segments) : resolvedRoot;
  if (segments.length === 0 || segments.includes(".") || segments.includes("..")) {
    return {
      ok: false,
      message: `refusing to delete the workspace root (${entry.relativePath})`,
    };
  }
  const withSep = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
  if (absDir === resolvedRoot || !absDir.startsWith(withSep)) {
    return {
      ok: false,
      message: `refusing to delete outside the workspace root: ${absDir}`,
    };
  }
  if (options.yes !== true) {
    return {
      ok: false,
      message: `delete requires --yes (this permanently removes ${absDir} from disk)`,
    };
  }
  try {
    workspacePath(resolvedRoot, entry.relativePath);
  } catch (error) {
    return { ok: false, message: firstErrorLine(error) };
  }
  const onDisk = existsSync(absDir);
  const worktreeProblem = onDisk ? repositoryMoveProblem(absDir) : null;
  if (worktreeProblem) return { ok: false, message: worktreeProblem };
  let trashPath: string | undefined;
  if (onDisk) {
    try {
      if (options.trash === true) {
        let stamp = Date.now();
        trashPath = path.join(
          workspaceTrashDir(resolvedRoot, env),
          `${entry.owner}-${entry.name}-${stamp}`,
        );
        while (existsSync(trashPath)) {
          stamp += 1;
          trashPath = path.join(
            workspaceTrashDir(resolvedRoot, env),
            `${entry.owner}-${entry.name}-${stamp}`,
          );
        }
        assertWorkspacePath(workspaceTrashDir(resolvedRoot, env), trashPath);
        workspacePath(resolvedRoot, entry.relativePath);
        moveDir(absDir, trashPath);
      } else {
        const rm =
          options.rmImpl ?? ((target: string) => rmSync(target, { recursive: true, force: true }));
        rm(absDir);
      }
    } catch (error) {
      return {
        ok: false,
        message: `failed to delete ${entry.relativePath} (${firstErrorLine(error)}) \u2014 partial removal possible, inventory unchanged, retry the command`,
      };
    }
  }
  await updateWorkspace(
    root,
    (current) => ({
      config: { ...current, ...removeInventoryEntry(current, entry) },
      result: undefined,
    }),
    env,
  );
  return {
    ok: true,
    ...(trashPath !== undefined ? { trashPath } : {}),
    message: onDisk
      ? trashPath !== undefined
        ? `deleted ${entryKey(entry)} (moved ${entry.relativePath} to ${trashPath} \u2014 press z in the dashboard to undo)`
        : `deleted ${entryKey(entry)} (removed ${entry.relativePath})`
      : `deleted ${entryKey(entry)} (directory was already missing)`,
  };
}

export interface ArchiveOptions {
  moveImpl?: (source: string, dest: string) => void;
}

export async function archiveRepository(
  root: string,
  config: RepotruckConfig,
  ref: string,
  github: LifecycleGithub,
  options: ArchiveOptions = {},
  env?: EnvLike,
): Promise<LifecycleResult> {
  const match = resolveRepoRef(config, ref);
  if (match === null) {
    return { ok: false, message: notTrackedMessage(ref, env) };
  }
  const entry = match.entry;
  try {
    workspacePath(root, entry.relativePath);
  } catch (error) {
    return { ok: false, message: firstErrorLine(error) };
  }
  let info: RepoInfo;
  const worktreeProblem = repositoryMoveProblem(path.join(root, entry.relativePath));
  if (worktreeProblem) return { ok: false, message: worktreeProblem };
  try {
    info = await github.archiveRepo(entry.owner, entry.name);
  } catch (error) {
    return {
      ok: false,
      message: `archiving ${entryKey(entry)} on GitHub failed (${firstErrorLine(error)}) \u2014 nothing changed locally`,
    };
  }
  const updated: RepoInventoryEntry = {
    ...entry,
    category: "archived",
    updatedAt: info.updatedAt,
  };
  const targetDir = targetDirFor(
    root,
    {
      owner: entry.owner,
      name: entry.name,
      isArchived: true,
      isFork: false,
      language: entry.language,
    },
    config.preset,
    entry.internal,
  );
  const currentDir = path.join(root, ...entry.relativePath.split("/"));
  const targetRel = toPosixRelative(root, targetDir);
  const needsMove = targetRel.toLowerCase() !== entry.relativePath.toLowerCase();

  if (needsMove) {
    if (existsSync(currentDir)) {
      const move = options.moveImpl ?? moveDir;
      try {
        workspacePath(root, entry.relativePath);
        assertWorkspacePath(root, targetDir);
        move(currentDir, targetDir);
      } catch (error) {
        await updateWorkspace(
          root,
          (current) => ({
            config: {
              ...current,
              repos: current.repos.map((item) =>
                repoKeyEquals(item, entry.owner, entry.name) ? updated : item,
              ),
            },
            result: undefined,
          }),
          env,
        );
        return {
          ok: false,
          message: `archive succeeded on GitHub but moving to ${targetRel} failed (${firstErrorLine(error)}) \u2014 run 'repotruck archive ${entryKey(entry)}' again to retry the move`,
        };
      }
    }
    await updateWorkspace(
      root,
      (current) => {
        const aliases: Record<string, string> = { ...(current.aliases ?? {}) };
        for (const [alias, target] of Object.entries(aliases)) {
          if (target.toLowerCase() === entry.relativePath.toLowerCase()) {
            aliases[alias] = targetRel;
          }
        }
        const repos = current.repos.map((item) =>
          repoKeyEquals(item, entry.owner, entry.name)
            ? { ...updated, relativePath: targetRel }
            : item,
        );
        return { config: { ...current, repos, aliases }, result: undefined };
      },
      env,
    );
    return {
      ok: true,
      message: `archived ${entryKey(entry)} (category: ${entry.category} -> archived, moved to ${targetRel})`,
    };
  }

  await updateWorkspace(
    root,
    (current) => ({
      config: {
        ...current,
        repos: current.repos.map((item) =>
          repoKeyEquals(item, entry.owner, entry.name) ? updated : item,
        ),
      },
      result: undefined,
    }),
    env,
  );
  return {
    ok: true,
    message: `archived ${entryKey(entry)} (category: ${entry.category} -> archived, already at ${entry.relativePath})`,
  };
}

export interface RemoteHealthReader {
  getRepoRemoteHealth(owner: string, name: string): Promise<RemoteRepoHealth>;
}

export interface RepoStatusLine {
  key: string;
  line: string;
  relativePath?: string;
  aliases?: string[];
  dirty?: boolean;
  problem?: "not-repository" | "unknown-status" | "activity-unavailable";
  resume?: ResumeInfo;
  ahead?: number;
  behind?: number;
  missing?: boolean;
  worktree?: boolean;
  details?: DetailedGitStatus;
  remote?: RemoteRepoHealth;
}

export interface WorkspaceStatusOptions {
  concurrency?: number;
  detail?: boolean;
  resume?: boolean;
  remote?: boolean;
  github?: RemoteHealthReader;
}

export interface WorkspaceStatus {
  lastSync: string | null;
  repos: RepoStatusLine[];
}

export async function workspaceStatus(
  root: string,
  config: RepotruckConfig,
  options: WorkspaceStatusOptions = {},
): Promise<WorkspaceStatus> {
  const aliasByPath = new Map<string, string[]>();
  for (const [alias, target] of Object.entries(config.aliases ?? {})) {
    const list = aliasByPath.get(target.toLowerCase()) ?? [];
    list.push(alias);
    aliasByPath.set(target.toLowerCase(), list);
  }
  const limit = createCloneLimiter(options.concurrency ?? 5);
  const repos = await Promise.all(
    config.repos.map((entry) =>
      limit(async (): Promise<RepoStatusLine> => {
        const key = entryKey(entry);
        const relativePath = entry.relativePath;
        const aliases = aliasByPath.get(relativePath.toLowerCase()) ?? [];
        const dir = path.join(root, ...entry.relativePath.split("/"));
        if (!existsSync(dir)) {
          return {
            key,
            relativePath,
            aliases,
            line: `${key} \u2014 MISSING on disk`,
            missing: true,
          };
        }
        const worktree = isLinkedWorktree(dir);
        let problem: RepoStatusLine["problem"];
        const git = simpleGit(dir);
        let inside: string;
        try {
          inside =
            inspectGitDotEntry(dir).kind === "none"
              ? ""
              : (await git.raw(["rev-parse", "--is-inside-work-tree"])).trim();
        } catch {
          inside = "";
        }
        const parts: string[] = [];
        let isDirty = false;
        let aheadNum = 0;
        let behindNum = 0;
        if (inside !== "true") {
          problem = "not-repository";
          parts.push("not a git repository");
        } else {
          try {
            const status = await git.raw(["status", "--porcelain"]);
            isDirty = status.trim().length > 0;
            parts.push(isDirty ? "dirty" : "clean");
          } catch {
            problem = "unknown-status";
            parts.push("unknown git status");
          }
          try {
            const { ahead, behind } = await aheadBehindCount(git);
            aheadNum = ahead;
            behindNum = behind;
            parts.push(`ahead ${ahead}`, `behind ${behind}`);
          } catch {
            parts.push("no upstream");
          }
        }
        if (worktree) parts.push("worktree");
        parts.push(`category ${entry.category}`);
        if (entry.custom === true) parts.push("custom");
        if (aliases.length > 0) {
          parts.push(`alias ${aliases.join(", ")}`);
        }
        let details: DetailedGitStatus | undefined;
        if (options.detail && !problem) {
          try {
            details = await collectDetailedGitStatus(git);
          } catch {
            // ignore detail collection failure
          }
        }
        let resume: ResumeInfo | undefined;
        if (options.resume && !problem) {
          try {
            resume = await collectResume(dir);
          } catch {
            problem = "activity-unavailable";
            parts.push("activity unavailable");
          }
        }
        let remote: RemoteRepoHealth | undefined;
        if (options.remote && options.github !== undefined) {
          try {
            remote = await options.github.getRepoRemoteHealth(entry.owner, entry.name);
            parts.push(`PRs ${remote.openPrs}`, `CI ${remote.ciState}`);
          } catch {
            remote = { defaultBranch: null, openPrs: 0, ciState: "unknown" };
            parts.push("CI unknown");
          }
        }
        return {
          key,
          relativePath,
          aliases,
          line: `${key} \u2014 ${parts.join(", ")}`,
          ...(problem ? { problem } : { dirty: isDirty }),
          ...(resume ? { resume } : {}),
          ahead: aheadNum,
          behind: behindNum,
          missing: false,
          ...(worktree ? { worktree: true } : {}),
          details,
          ...(remote !== undefined ? { remote } : {}),
        };
      }),
    ),
  );
  return { lastSync: config.lastSync ?? null, repos };
}
