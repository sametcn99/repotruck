import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, renameSync, rmdirSync, rmSync } from "node:fs";
import path from "node:path";

function errorLine(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).split("\n")[0]!;
}

export interface MoveFsDeps {
  renameSync?: typeof renameSync;
  mkdirSync?: typeof mkdirSync;
  cpSync?: typeof cpSync;
  rmSync?: typeof rmSync;
  existsSync?: typeof existsSync;
  rmdirSync?: typeof rmdirSync;
}

export function moveDir(src: string, dest: string, deps: MoveFsDeps = {}): void {
  const relation = path.relative(path.resolve(src), path.resolve(dest));
  if (
    relation === "" ||
    (!relation.startsWith(`..${path.sep}`) && relation !== ".." && !path.isAbsolute(relation))
  ) {
    throw new Error("cannot move a directory into itself");
  }
  const mkdirFn = deps.mkdirSync ?? mkdirSync;
  const renameFn = deps.renameSync ?? renameSync;
  const cpFn = deps.cpSync ?? cpSync;
  const rmFn = deps.rmSync ?? rmSync;
  const existsFn = deps.existsSync ?? existsSync;
  const rmdirFn = deps.rmdirSync ?? rmdirSync;

  if (existsFn(dest)) throw new Error(`destination already exists: ${dest}`);

  const destParent = path.dirname(dest);
  const firstCreated = mkdirFn(destParent, { recursive: true });
  try {
    renameFn(src, dest);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      (error as { code?: unknown }).code === "EXDEV"
    ) {
      const staging = path.join(destParent, `.repotruck-move-${randomUUID()}`);
      try {
        cpFn(src, staging, {
          recursive: true,
          errorOnExist: true,
          force: false,
          verbatimSymlinks: true,
          preserveTimestamps: true,
        });
        if (existsFn(dest)) throw new Error(`destination already exists: ${dest}`);
        renameSync(staging, dest);
      } catch (copyError) {
        // Never leave a half-copied destination behind; the source is intact.
        let cleanupProblem: unknown;
        try {
          rmFn(staging, { recursive: true, force: true });
        } catch (error) {
          cleanupProblem = error;
        }
        // Best-effort cleanup of empty parent directories created for destination
        try {
          let cur = destParent;
          while (firstCreated !== undefined) {
            if (existsFn(cur)) {
              try {
                rmdirFn(cur);
              } catch {
                break; // Stop climbing if directory is not empty or can't be removed
              }
            }
            if (cur === firstCreated) break;
            cur = path.dirname(cur);
          }
        } catch {
          /* best effort cleanup */
        }
        if (cleanupProblem !== undefined)
          throw new Error(
            `${errorLine(copyError)}; partial copy remains at ${staging}, source preserved at ${src}; cleanup failed: ${errorLine(cleanupProblem)}`,
          );
        throw copyError;
      }
      try {
        rmFn(src, { recursive: true, force: true });
      } catch (error) {
        throw new Error(
          `cross-device copy completed at ${dest}, but source cleanup failed at ${src}; both copies retained (${errorLine(error)})`,
        );
      }
      return;
    }
    throw error;
  }
}
