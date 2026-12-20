import { simpleGit } from "simple-git";
import { inspectGitDotEntry, listRepoWorktrees } from "./worktree.ts";

export interface ResumeInfo {
  lastActivity: number;
  branches: {
    name: string;
    updated: number;
    subject: string;
    upstream: string | null;
    ahead: number | null;
  }[];
  stashes: { ref: string; updated: number; subject: string }[];
  worktrees: { path: string; branch: string | null; changes: number | null }[];
}

const lines = (raw: string) => raw.split(/\r?\n/).filter(Boolean);
const localGit = (dir: string) => simpleGit(dir).env("LC_ALL", "C");

// Use cached tracking refs only. No upstream is distinct from an up-to-date branch.
export async function collectResume(dir: string): Promise<ResumeInfo> {
  const git = localGit(dir);
  const refs = await git.raw([
    "for-each-ref",
    "--sort=-committerdate",
    "--format=%(refname:strip=2)%09%(committerdate:unix)%09%(upstream:short)%09%(upstream:track,nobracket)%09%(subject)",
    "refs/heads/",
  ]);
  const branches = lines(refs).map((line) => {
    const [name = "", stamp = "", upstream, track = "", ...subject] = line.split("\t");
    return {
      name,
      updated: Number(stamp),
      subject: subject.join(" "),
      upstream: upstream || null,
      ahead: !upstream || track === "gone" ? null : Number(/ahead (\d+)/.exec(track)?.[1] ?? 0),
    };
  });
  const stashes = lines(await git.raw(["stash", "list", "--format=%gd%x09%ct%x09%gs"])).map(
    (line) => {
      const [ref = "", stamp = "", ...subject] = line.split("\t");
      return { ref, updated: Number(stamp), subject: subject.join(" ") };
    },
  );
  const worktrees: ResumeInfo["worktrees"] = [];
  for (const tree of await listRepoWorktrees(dir)) {
    if (tree.bare) continue;
    let changes: number | null = null;
    if (inspectGitDotEntry(tree.path).kind !== "none") {
      try {
        changes = lines(
          await localGit(tree.path).raw([
            "--no-optional-locks",
            "status",
            "--porcelain",
            "--untracked-files=normal",
          ]),
        ).length;
      } catch {
        /* Keep inaccessible checkouts visible. */
      }
    }
    worktrees.push({ path: tree.path, branch: tree.branch, changes });
  }
  const lastActivity = Math.max(branches[0]?.updated ?? 0, stashes[0]?.updated ?? 0);
  return { lastActivity, branches, stashes, worktrees };
}

export function resumeLines(info: ResumeInfo, since = 0): string[] {
  const result: string[] = [];
  for (const tree of info.worktrees) {
    result.push(
      `${tree.branch ?? "detached"} · ${tree.changes === null ? "unavailable" : tree.changes ? `${tree.changes} changed` : "clean"} · ${tree.path}`,
    );
  }
  for (const branch of info.branches) {
    if (branch.updated < since && branch.ahead === 0) continue;
    const state =
      branch.ahead === null
        ? branch.upstream
          ? "upstream gone"
          : "no upstream"
        : branch.ahead
          ? `${branch.ahead} unpushed`
          : "synced or behind";
    result.push(
      `${branch.name} · ${state} · ${new Date(branch.updated * 1000).toISOString().slice(0, 10)} · ${branch.subject}`,
    );
  }
  for (const stash of info.stashes) result.push(`${stash.ref} · ${stash.subject}`);
  return result;
}
