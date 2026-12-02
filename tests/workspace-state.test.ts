import { afterEach, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { listWorkspaceSnapshots, workspaceBackupsDir } from "../src/services/backups.ts";
import { codeIndexPath, searchCode } from "../src/services/codeSearch.ts";
import { deleteRepository, workspaceTrashDir } from "../src/services/lifecycle.ts";
import { moveDir } from "../src/services/mover.ts";
import { reorganizeJournalPath, reorganizeWorkspace } from "../src/services/reorganizer.ts";
import { listTrashEntries, restoreTrashEntry } from "../src/services/trash.ts";
import { registerWorkspace, updateWorkspace } from "../src/services/workspace.ts";
import { agentsRecoveryPath } from "../src/services/workspaceRecovery.ts";
import { restoreWorkspaceSnapshot } from "../src/services/workspaceRegistry.ts";
import { migrateWorkspaceState } from "../src/services/workspaceState.ts";
import { workspaceFixture } from "./helpers/hardening.ts";

const fixtures: ReturnType<typeof workspaceFixture>[] = [];
function fixture() {
  const result = workspaceFixture();
  fixtures.push(result);
  return result;
}
afterEach(() => {
  for (const f of fixtures.splice(0)) f.cleanup();
});

test("normal operations keep application state in the configured directory", async () => {
  const f = fixture();
  await registerWorkspace(f.root, f.env);
  expect(existsSync(path.join(f.root, ".repotruck"))).toBe(false);
  await updateWorkspace(f.root, () => ({ config: f.config, result: undefined }), f.env);

  const otherRoot = path.join(f.base, "other", path.basename(f.root));
  await registerWorkspace(otherRoot, f.env);
  expect(await listWorkspaceSnapshots(otherRoot, f.env)).toEqual([]);
  expect((await listWorkspaceSnapshots(f.root, f.env))[0]?.repoCount).toBe(0);

  writeFileSync(path.join(f.repoDir, "file.ts"), "export function example() {}");
  const search = await searchCode({
    root: f.root,
    config: f.config,
    pattern: "example",
    offline: true,
    env: f.env,
  });
  expect(search.matches[0]?.name).toBe("example");
  expect(existsSync(codeIndexPath(f.root, f.env))).toBe(true);
  expect(existsSync(codeIndexPath(otherRoot, f.env))).toBe(false);

  const deleted = await deleteRepository(
    f.root,
    f.config,
    "acme/api",
    { yes: true, trash: true },
    f.env,
  );
  expect(deleted.ok).toBe(true);
  expect(path.dirname(deleted.trashPath!)).toBe(workspaceTrashDir(f.root, f.env));
  expect(listTrashEntries(otherRoot, f.env)).toEqual([]);
  expect((await restoreTrashEntry(f.root, "acme/api", { env: f.env })).ok).toBe(true);
  expect(readFileSync(path.join(f.repoDir, "sentinel.txt"), "utf8")).toBe("user data\n");
  expect((await reorganizeWorkspace(f.root, "flat-by-owner", { env: f.env })).moved).toHaveLength(
    1,
  );
  expect(existsSync(reorganizeJournalPath(f.root, f.env))).toBe(false);
  expect(existsSync(agentsRecoveryPath(f.root, f.env))).toBe(false);
  expect(existsSync(path.join(f.root, ".repotruck"))).toBe(false);
});

test("CLI migration preserves existing snapshots and a dirty Gist and can be repeated offline", async () => {
  const f = fixture();
  const id = "c".repeat(32);
  await updateWorkspace(
    f.root,
    () => ({ config: { ...f.config, gists: [{ id }] }, result: undefined }),
    f.env,
  );

  const legacy = path.join(f.root, ".repotruck");
  const backupName = "repotruck-2026-01-01T00-00-00-000Z.json";
  const oldInventory = JSON.stringify({ ...f.config, aliases: { snapshot: "acme/source/api" } });
  const newInventory = JSON.stringify(f.config);
  mkdirSync(path.join(legacy, "backups"), { recursive: true });
  writeFileSync(path.join(legacy, "backups", backupName), oldInventory);
  const globalBackups = workspaceBackupsDir(f.root, f.env);
  mkdirSync(globalBackups, { recursive: true });
  writeFileSync(path.join(globalBackups, backupName), newInventory);

  const trashed = path.join(legacy, "trash", "acme-old-1763000000000");
  mkdirSync(trashed, { recursive: true });
  writeFileSync(path.join(trashed, "notes.txt"), "keep notes");
  writeFileSync(path.join(legacy, "code-index.json"), '{"version":1,"grammars":[],"files":[]}');
  writeFileSync(path.join(legacy, "pending-agents.json"), '{"version":1}\n');
  writeFileSync(
    path.join(legacy, "reorganize-journal.json"),
    JSON.stringify({
      version: 1,
      preset: "categorized",
      timestamp: new Date().toISOString(),
      moves: [],
    }),
  );

  const oldGist = path.join(legacy, "gists", id);
  mkdirSync(oldGist, { recursive: true });
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git(oldGist, "init", "-q");
  git(oldGist, "remote", "add", "origin", `https://gist.github.com/${id}.git`);
  writeFileSync(path.join(oldGist, "note.txt"), "committed");
  git(oldGist, "add", "note.txt");
  git(
    oldGist,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.test",
    "commit",
    "-qm",
    "initial",
  );
  const originalCommit = git(oldGist, "rev-parse", "HEAD");
  writeFileSync(path.join(oldGist, "note.txt"), "dirty");
  mkdirSync(path.join(legacy, "gists", ".repotruck-locks"));
  mkdirSync(path.join(path.dirname(f.repoDir), ".repotruck-locks"));

  const migrate = () =>
    JSON.parse(
      execFileSync(process.execPath, ["src/cli.ts", "workspaces", "migrate", f.root, "--json"], {
        encoding: "utf8",
        env: { ...process.env, ...f.env, REPOTRUCK_OFFLINE: "1" },
      }),
    );
  expect(migrate()).toMatchObject({ ok: true, movedGists: [id], remaining: [] });
  expect(migrate()).toMatchObject({ ok: true, movedGists: [], remaining: [] });
  expect(existsSync(legacy)).toBe(false);
  expect(existsSync(path.join(path.dirname(f.repoDir), ".repotruck-locks"))).toBe(false);
  const gist = path.join(f.root, "gists", id);
  expect(git(gist, "rev-parse", "HEAD")).toBe(originalCommit);
  expect(git(gist, "status", "--short")).toBe("M note.txt");
  expect(readFileSync(path.join(gist, "note.txt"), "utf8")).toBe("dirty");
  expect(readFileSync(path.join(f.root, "AGENTS.md"), "utf8")).toContain(`(gists/${id}/)`);
  expect(readFileSync(path.join(globalBackups, backupName), "utf8")).toBe(newInventory);
  const snapshots = await listWorkspaceSnapshots(f.root, f.env);
  const old = snapshots.find((snapshot) => readFileSync(snapshot.absPath, "utf8") === oldInventory);
  expect(old).toBeDefined();
  expect((await restoreWorkspaceSnapshot(f.root, old!.file, f.env)).restored?.aliases).toEqual({
    snapshot: "acme/source/api",
  });
  const [trash] = listTrashEntries(f.root, f.env);
  expect(readFileSync(path.join(trash!.absPath, "notes.txt"), "utf8")).toBe("keep notes");
  expect(existsSync(codeIndexPath(f.root, f.env))).toBe(true);
  expect(existsSync(reorganizeJournalPath(f.root, f.env))).toBe(true);
  await reorganizeWorkspace(f.root, undefined, { resume: true, env: f.env });
  expect(existsSync(reorganizeJournalPath(f.root, f.env))).toBe(false);
});

test("different journals are both preserved on migration conflict", async () => {
  const f = fixture();
  const global = reorganizeJournalPath(f.root, f.env);
  const legacy = path.join(f.root, ".repotruck", "reorganize-journal.json");
  for (const [file, bytes] of [
    [global, "global version"],
    [legacy, "legacy version"],
  ] as const) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  }
  await expect(migrateWorkspaceState(f.root, f.env)).rejects.toThrow(
    "Two unfinished reorganize journals",
  );
  expect(readFileSync(global, "utf8")).toBe("global version");
  expect(readFileSync(legacy, "utf8")).toBe("legacy version");
});

test.skipIf(process.platform === "win32")(
  "physical workspace aliases share state and EXDEV preserves relative links",
  async () => {
    const f = fixture();
    const alias = path.join(f.base, "alias");
    symlinkSync(f.root, alias, "dir");
    expect(codeIndexPath(alias, f.env)).toBe(codeIndexPath(f.root, f.env));

    symlinkSync("sentinel.txt", path.join(f.repoDir, "relative-link"));
    const destination = path.join(f.base, "restored");
    moveDir(f.repoDir, destination, {
      renameSync: () => {
        throw Object.assign(new Error("cross-device"), { code: "EXDEV" });
      },
    });
    expect(existsSync(f.repoDir)).toBe(false);
    expect(readlinkSync(path.join(destination, "relative-link"))).toBe("sentinel.txt");
    expect(readFileSync(path.join(destination, "relative-link"), "utf8")).toBe("user data\n");
  },
);

test("normal operations with another config directory leave legacy backups in place", async () => {
  const f = fixture();
  const otherEnv = { REPOTRUCK_CONFIG_DIR: path.join(f.base, "isolated-config") };
  const legacy = path.join(f.root, ".repotruck", "backups");
  const name = "repotruck-2026-01-01T00-00-00-000Z.json";
  const file = path.join(legacy, name);
  const bytes = JSON.stringify(f.config);
  mkdirSync(legacy, { recursive: true });
  writeFileSync(file, bytes);

  await registerWorkspace(f.root, otherEnv);
  await updateWorkspace(f.root, () => ({ config: f.config, result: undefined }), otherEnv);
  await searchCode({
    root: f.root,
    config: f.config,
    pattern: "example",
    offline: true,
    env: otherEnv,
  });
  expect((await listWorkspaceSnapshots(f.root, otherEnv)).map((item) => item.file)).toContain(name);
  expect(readFileSync(file, "utf8")).toBe(bytes);
  expect(existsSync(path.join(workspaceBackupsDir(f.root, otherEnv), name))).toBe(false);
});
