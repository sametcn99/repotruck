import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import type { AgentsMdGist, AgentsMdTemplateBlock } from "./agentsMd.ts";
import { type RepotruckConfig, writeAgentsMd } from "./config.ts";
import { writeFileAtomic } from "./fsUtils.ts";
import { GistGit } from "./gistGit.ts";
import { assertWorkspacePath } from "./workspacePaths.ts";
import { findLinkedWorktrees, inspectGitDotEntry } from "./worktree.ts";

export function agentsRecoveryPath(root: string) {
  return assertWorkspacePath(root, path.join(root, ".repotruck", "pending-agents.json"));
}

export async function prepareAgentsUpdate(root: string) {
  const file = agentsRecoveryPath(root);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFileAtomic(file, '{"version":1}\n');
}

export function workspaceGistIndex(root: string, gists: RepotruckConfig["gists"]): AgentsMdGist[] {
  const git = new GistGit(root);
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
) {
  const worktrees = await findLinkedWorktrees(root, 4).catch(() => []);
  await writeAgentsMd(
    root,
    config.repos,
    config.preset,
    config.lastSync,
    config.aliases,
    template,
    { pinned: config.pinned, worktrees, gists: workspaceGistIndex(root, config.gists) },
  );
  await rm(agentsRecoveryPath(root), { force: true });
}

export async function recoverWorkspaceMap(root: string, config: RepotruckConfig) {
  if (existsSync(agentsRecoveryPath(root))) await regenerateWorkspaceMap(root, config);
}
