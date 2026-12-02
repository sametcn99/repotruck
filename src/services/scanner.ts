import type { Dirent } from "node:fs";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { simpleGit } from "simple-git";
import type { CustomPreset } from "../presets/index.ts";
import type { EnvLike, RepoInventoryEntry, RepotruckConfig } from "./config.ts";
import { forkFromCheckoutPath } from "./forkSource.ts";
import { repoKeyEquals } from "./fsUtils.ts";
import { moveDir } from "./mover.ts";
import { GITHUB_HOST, parseGitUrl } from "./singleCloner.ts";
import { targetDirFor, toPosixRelative, updateWorkspace } from "./workspace.ts";
import { assertWorkspacePath } from "./workspacePaths.ts";
import { inspectGitDotEntry } from "./worktree.ts";

export interface DiscoveredRepo {
  owner: string;
  name: string;
  relativePath: string;
  absolutePath: string;
  remoteUrl: string;
  internal: boolean;
}

export interface LocalCheckout {
  relativePath: string;
  absolutePath: string;
  remoteUrl: string | null;
}

export interface ScanResult {
  root: string;
  allDiscovered: DiscoveredRepo[];
  unregistered: DiscoveredRepo[];
  tracked: DiscoveredRepo[];
}

export interface AdoptPlan {
  repo: DiscoveredRepo;
  targetPath: string;
  targetRelativePath: string;
  needsMove: boolean;
}

export const MAX_SCAN_DEPTH = 6;

const IGNORED_DIRS = new Set([
  "node_modules",
  "vendor",
  "bower_components",
  "target",
  "dist",
  "build",
  ".next",
  "__pycache__",
  ".svn",
  ".hg",
  ".git",
  ".repotruck",
]);

export async function scanLocalCheckouts(
  root: string,
  maxDepth = MAX_SCAN_DEPTH,
  signal?: AbortSignal,
): Promise<LocalCheckout[]> {
  const found: LocalCheckout[] = [];
  const resolvedRoot = path.resolve(root);

  const walk = async (dir: string, depth: number): Promise<void> => {
    signal?.throwIfAborted();
    if (depth > maxDepth) return;
    let items: Dirent[];
    try {
      items = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      signal?.throwIfAborted();
      if (!item.isDirectory()) continue;
      if (IGNORED_DIRS.has(item.name) || item.name.startsWith(".")) continue;
      const full = path.join(dir, item.name);
      const gitDot = inspectGitDotEntry(full);
      if (gitDot.kind === "worktree") {
        continue;
      }
      if (gitDot.kind === "repo") {
        let remoteUrl: string | null = null;
        try {
          const remote = await simpleGit(full).raw(["remote", "get-url", "origin"]);
          remoteUrl = remote.trim();
        } catch {}
        if (remoteUrl?.toLowerCase().startsWith("https://gist.github.com/")) continue;
        found.push({
          relativePath: toPosixRelative(resolvedRoot, full),
          absolutePath: full,
          remoteUrl,
        });
        continue;
      }
      await walk(full, depth + 1);
    }
  };

  await walk(resolvedRoot, 0);
  return found.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

export function identifyCheckout(
  checkout: LocalCheckout,
  hosts: readonly string[] = [GITHUB_HOST],
): DiscoveredRepo | null {
  if (checkout.remoteUrl === null) return null;
  const parsed = parseGitUrl(checkout.remoteUrl, hosts);
  if (parsed === null) return null;
  return {
    ...checkout,
    ...parsed,
    remoteUrl: checkout.remoteUrl,
    internal: !checkout.relativePath.toLowerCase().startsWith("community/"),
  };
}

export async function scanForRepos(
  root: string,
  maxDepth = MAX_SCAN_DEPTH,
  hosts: readonly string[] = [GITHUB_HOST],
  signal?: AbortSignal,
): Promise<DiscoveredRepo[]> {
  const checkouts = await scanLocalCheckouts(root, maxDepth, signal);
  return checkouts
    .map((checkout) => identifyCheckout(checkout, hosts))
    .filter((repo) => repo !== null);
}

export async function scanWorkspaceRepos(
  root: string,
  config: RepotruckConfig,
  hosts: readonly string[] = [GITHUB_HOST],
  signal?: AbortSignal,
): Promise<ScanResult> {
  const discovered = await scanForRepos(root, MAX_SCAN_DEPTH, hosts, signal);
  const tracked: DiscoveredRepo[] = [];
  const unregistered: DiscoveredRepo[] = [];

  for (const item of discovered) {
    const isTracked = config.repos.some((entry) => repoKeyEquals(entry, item.owner, item.name));
    if (isTracked) {
      tracked.push(item);
    } else {
      unregistered.push(item);
    }
  }

  return {
    root,
    allDiscovered: discovered,
    unregistered,
    tracked,
  };
}

export function buildAdoptPlan(
  root: string,
  config: RepotruckConfig,
  repos: DiscoveredRepo[],
  customPresets: readonly CustomPreset[] = [],
): AdoptPlan[] {
  const plans: AdoptPlan[] = [];
  for (const repo of repos) {
    const fork = forkFromCheckoutPath(repo);
    const targetDir = targetDirFor(
      root,
      { ...repo, isArchived: false, isFork: false, ...fork },
      config.preset,
      repo.internal,
      customPresets,
    );
    const targetRelative = toPosixRelative(root, targetDir);
    const needsMove = targetRelative.toLowerCase() !== repo.relativePath.toLowerCase();
    plans.push({
      repo,
      targetPath: targetDir,
      targetRelativePath: targetRelative,
      needsMove,
    });
  }
  return plans;
}

export interface AdoptOptions {
  dryRun?: boolean;
  moveImpl?: (src: string, dest: string) => void;
  env?: EnvLike;
}

export interface AdoptExecutionResult {
  adopted: Array<{ key: string; from: string; to: string }>;
  errors: Array<{ key: string; error: string }>;
}

export async function adoptUnregisteredRepos(
  root: string,
  _config: RepotruckConfig,
  plans: AdoptPlan[],
  options: AdoptOptions = {},
): Promise<AdoptExecutionResult> {
  const move = options.moveImpl ?? moveDir;
  const adopted: Array<{ key: string; from: string; to: string }> = [];
  const errors: Array<{ key: string; error: string }> = [];

  for (const plan of plans) {
    const key = `${plan.repo.owner}/${plan.repo.name}`;
    if (options.dryRun === true) {
      adopted.push({ key, from: plan.repo.relativePath, to: plan.targetRelativePath });
      continue;
    }

    try {
      assertWorkspacePath(root, plan.repo.absolutePath);
      assertWorkspacePath(root, plan.targetPath);
      if (plan.needsMove) {
        if (existsSync(plan.targetPath)) {
          errors.push({
            key,
            error: `destination already exists on disk: ${plan.targetRelativePath}`,
          });
          continue;
        }
        move(plan.repo.absolutePath, plan.targetPath);
      }
      await updateWorkspace(
        root,
        (current) => {
          const entryExists = current.repos.some((r) =>
            repoKeyEquals(r, plan.repo.owner, plan.repo.name),
          );
          if (entryExists) return { config: current, result: undefined };

          const fork = forkFromCheckoutPath(plan.repo);
          const newEntry: RepoInventoryEntry = {
            owner: plan.repo.owner,
            name: plan.repo.name,
            category: fork ? "forks" : "source",
            ...(fork?.forkSourceOwner ? { forkSourceOwner: fork.forkSourceOwner } : {}),
            language: null,
            relativePath: plan.targetRelativePath,
            internal: plan.repo.internal,
            custom: false,
            updatedAt: new Date().toISOString(),
          };

          return {
            config: {
              ...current,
              repos: [...current.repos, newEntry],
            },
            result: undefined,
          };
        },
        options.env,
      );
      adopted.push({ key, from: plan.repo.relativePath, to: plan.targetRelativePath });
    } catch (err) {
      errors.push({ key, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return { adopted, errors };
}
