import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
} from "node:fs";
import path from "node:path";
import { appConfigDir, type EnvLike } from "./config.ts";
import { moveDir } from "./moveDir.ts";
import { withWorkspaceLock } from "./workspaceLock.ts";
import { workspacePath } from "./workspacePaths.ts";

export const BACKUP_FILENAME_PATTERN =
  /^repotruck-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z(?:-\d+)?\.json$/;

export function physicalPath(target: string): string {
  const resolved = path.resolve(target);
  try {
    return realpathSync.native(resolved);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const parent = path.dirname(resolved);
    return parent === resolved
      ? resolved
      : path.join(physicalPath(parent), path.basename(resolved));
  }
}

export function pathKey(target: string): string {
  const physical = physicalPath(target);
  return createHash("sha256")
    .update(process.platform === "win32" ? physical.toLowerCase() : physical)
    .digest("hex");
}

export function workspaceStatePath(root: string, relative: string, env: EnvLike = process.env) {
  return workspacePath(physicalPath(appConfigDir(env)), `workspaces/${pathKey(root)}/${relative}`);
}

export function legacyStatePath(root: string, relative?: string, env: EnvLike = process.env) {
  const directory = workspacePath(root, ".repotruck");
  // The application directory is also ~/.repotruck when HOME itself is the workspace.
  if (pathKey(directory) === pathKey(appConfigDir(env))) return null;
  return relative === undefined ? directory : workspacePath(directory, relative);
}

export function removeEmptyDirectory(dir: string): void {
  try {
    // rmdir refuses non-empty directories. Leave unknown files and active locks in place.
    rmdirSync(dir);
  } catch (error) {
    if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes((error as NodeJS.ErrnoException).code ?? "")) {
      throw error;
    }
  }
}

export function cleanLegacyWorkspaceState(root: string, env?: EnvLike): void {
  const directory = legacyStatePath(root, undefined, env);
  if (directory === null || !existsSync(directory)) return;
  for (const relative of ["gist-locks", "gists/.repotruck-locks", "gists"]) {
    const candidate = workspacePath(directory, relative);
    if (existsSync(candidate) && lstatSync(candidate).isDirectory())
      removeEmptyDirectory(candidate);
  }
  removeEmptyDirectory(directory);
}

function uniqueDestination(dir: string, name: string, kind: "backups" | "trash"): string {
  let destination = workspacePath(dir, name);
  if (!existsSync(destination)) return destination;
  if (kind === "backups") {
    const base = name.replace(/(?:-\d+)?\.json$/, "");
    for (let n = 1; existsSync(destination); n++) {
      destination = workspacePath(dir, `${base}-${n}.json`);
    }
  } else {
    const match = /^(.*)-(\d{10,})$/.exec(name);
    let stamp = match ? BigInt(match[2]!) : BigInt(Date.now());
    const base = match?.[1] ?? name;
    while (existsSync(destination)) {
      destination = workspacePath(dir, `${base}-${++stamp}`);
    }
  }
  return destination;
}

function migrateCollection(root: string, legacy: string, kind: "backups" | "trash", env?: EnvLike) {
  const source = workspacePath(legacy, kind);
  if (!existsSync(source) || !lstatSync(source).isDirectory()) return;
  const target = workspaceStatePath(root, kind, env);
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const recognized =
      kind === "backups"
        ? entry.isFile() && BACKUP_FILENAME_PATTERN.test(entry.name)
        : entry.isDirectory() && !entry.name.startsWith(".");
    if (!recognized) continue;
    moveDir(workspacePath(source, entry.name), uniqueDestination(target, entry.name, kind));
  }
  removeEmptyDirectory(source);
}

export async function migrateWorkspaceState(root: string, env?: EnvLike): Promise<void> {
  const legacy = legacyStatePath(root, undefined, env);
  if (legacy === null || !existsSync(legacy) || !lstatSync(legacy).isDirectory()) return;
  const lock = workspaceStatePath(root, "migration", env);
  await withWorkspaceLock(
    async () => {
      if (!existsSync(legacy)) return;
      for (const name of ["reorganize-journal.json", "pending-agents.json", "code-index.json"]) {
        const source = workspacePath(legacy, name);
        if (!existsSync(source) || !lstatSync(source).isFile()) continue;
        let target = workspaceStatePath(root, name, env);
        if (existsSync(target)) {
          if (readFileSync(source).equals(readFileSync(target))) {
            unlinkSync(source);
            continue;
          }
          if (name === "reorganize-journal.json") {
            throw new Error(`Two unfinished reorganize journals exist at ${source} and ${target}`);
          }
          // Keep both files when a new global version was written before migration.
          let counter = 0;
          do {
            target = workspaceStatePath(root, `${name}.legacy-${++counter}`, env);
          } while (existsSync(target));
        }
        moveDir(source, target);
      }
      migrateCollection(root, legacy, "backups", env);
      migrateCollection(root, legacy, "trash", env);
      cleanLegacyWorkspaceState(root, env);
    },
    { env: { REPOTRUCK_CONFIG_DIR: path.dirname(lock) }, lockName: path.basename(lock) },
  );
}
