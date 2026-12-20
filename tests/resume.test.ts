import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { simpleGit } from "simple-git";
import { collectResume, resumeLines } from "../src/services/resume.ts";
import { updateWorkspace } from "../src/services/workspace.ts";

test("resume locates an inactive outgoing branch, stash and dirty linked checkout without switching", async () => {
  const base = mkdtempSync(path.join(tmpdir(), "resume-"));
  try {
    const root = path.join(base, "workspace");
    const dir = path.join(root, "project");
    mkdirSync(dir, { recursive: true });
    const env = { ...process.env, REPOTRUCK_CONFIG_DIR: path.join(base, "cfg") };
    await updateWorkspace(
      root,
      () => ({
        result: undefined,
        config: {
          version: 1,
          root,
          preset: "flat-by-owner",
          lastSync: null,
          repos: [
            {
              name: "project",
              owner: "me",
              category: "source",
              internal: true,
              relativePath: "project",
              language: null,
              updatedAt: new Date().toISOString(),
            },
          ],
        },
      }),
      env,
    );
    const cli = (...args: string[]) =>
      Bun.spawnSync([process.execPath, "src/cli.ts", ...args, "--dir", root, "--json"], { env });
    const broken = cli("status", "--check");
    expect(broken.exitCode).toBe(1);
    expect(JSON.parse(broken.stdout.toString()).repos[0].problem).toBe("not-repository");
    const git = simpleGit(dir);
    await git.raw(["init", "-b", "main"]);
    await git.raw(["config", "user.email", "test@example.com"]);
    await git.raw(["config", "user.name", "Test"]);
    await git.raw(["commit", "--allow-empty", "-m", "first"]);
    expect(cli("status", "--check").exitCode).toBe(0);
    await git.raw(["checkout", "--track", "-b", "topic", "main"]);
    await git.raw(["commit", "--allow-empty", "-m", "draft"]);
    writeFileSync(path.join(dir, "later"), "later");
    await git.raw(["stash", "push", "-u", "-m", "note"]);
    await git.raw(["checkout", "main"]);
    const wt = path.join(base, "other tree");
    await git.raw(["worktree", "add", "-b", "side", wt]);
    writeFileSync(path.join(wt, "unfinished"), "draft");
    const info = await collectResume(dir);
    expect(info.branches.find((b) => b.name === "topic")?.ahead).toBe(1);
    expect(info.branches.find((b) => b.name === "main")?.ahead).toBeNull();
    expect(info.worktrees.find((w) => w.branch === "side")?.changes).toBe(1);
    expect(info.stashes[0]?.subject).toContain("note");
    expect(resumeLines(info).join("\n")).toContain("topic · 1 unpushed");
    const result = cli("resume");
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout.toString()).repos[0].resume).toEqual(info);
    expect((await git.raw(["branch", "--show-current"])).trim()).toBe("main");
    expect(cli("resume", "--days", "0").exitCode).toBe(1);
  } finally {
    rmSync(base, { recursive: true, force: true, maxRetries: 3 });
  }
}, 30000);
