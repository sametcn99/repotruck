import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { isPresetRef, type PresetRef } from "../presets/index.ts";
import { firstErrorLine } from "./cloner.ts";
import { type EnvLike, isRepoInventoryEntry, type RepoInventoryEntry } from "./config.ts";
import { workspacePath } from "./workspacePaths.ts";
import { legacyStatePath, workspaceStatePath } from "./workspaceState.ts";

export interface ReorganizeJournalMove {
  key: string;
  from: string;
  to: string;
  status: "pending" | "done";
  /** Directory identity captured before the move; optional for v1 journal compatibility. */
  sourceIdentity?: { dev: string; ino: string; birthtimeNs: string };
  tmpPath?: string;
  forkSourceOwner?: string;
  adopted?: RepoInventoryEntry;
}

export interface ReorganizeJournal {
  version: 1;
  preset: PresetRef;
  timestamp: string;
  moves: ReorganizeJournalMove[];
}

export function reorganizeJournalPath(root: string, env?: EnvLike): string {
  return workspaceStatePath(root, "reorganize-journal.json", env);
}

export function findReorganizeJournal(root: string, env?: EnvLike): string {
  const target = reorganizeJournalPath(root, env);
  const legacy = legacyStatePath(root, "reorganize-journal.json", env);
  if (existsSync(target) || legacy === null || !existsSync(legacy)) return target;
  return legacy;
}

export function writeReorganizeJournalAtomically(
  root: string,
  journal: ReorganizeJournal,
  env?: EnvLike,
): void {
  const journalPath = reorganizeJournalPath(root, env);
  const dir = path.dirname(journalPath);
  mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `reorganize-journal.json.tmp-${randomUUID()}`);
  try {
    writeFileSync(tmpPath, JSON.stringify(journal, null, 2), "utf8");
    renameSync(tmpPath, journalPath);
  } finally {
    rmSync(tmpPath, { force: true });
  }
}

export function readReorganizeJournal(root: string, env?: EnvLike): ReorganizeJournal | null {
  const journalPath = findReorganizeJournal(root, env);
  const legacy = legacyStatePath(root, "reorganize-journal.json", env);
  if (
    legacy !== null &&
    legacy !== journalPath &&
    existsSync(legacy) &&
    !readFileSync(legacy).equals(readFileSync(journalPath))
  ) {
    throw new Error(`Two unfinished reorganize journals exist at ${legacy} and ${journalPath}`);
  }
  if (!existsSync(journalPath)) return null;
  const raw = readFileSync(journalPath, "utf8");
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.version === 1 &&
      isPresetRef(parsed.preset) &&
      typeof parsed.timestamp === "string" &&
      Number.isFinite(Date.parse(parsed.timestamp)) &&
      Array.isArray(parsed.moves)
    ) {
      for (const move of parsed.moves) {
        if (
          !move ||
          typeof move !== "object" ||
          typeof move.key !== "string" ||
          !/^[^/]+\/[^/]+$/.test(move.key) ||
          (move.status !== "pending" && move.status !== "done") ||
          typeof move.from !== "string" ||
          typeof move.to !== "string" ||
          (move.sourceIdentity !== undefined &&
            (!move.sourceIdentity ||
              typeof move.sourceIdentity.dev !== "string" ||
              typeof move.sourceIdentity.ino !== "string" ||
              typeof move.sourceIdentity.birthtimeNs !== "string")) ||
          (move.tmpPath !== undefined && typeof move.tmpPath !== "string") ||
          (move.forkSourceOwner !== undefined &&
            (typeof move.forkSourceOwner !== "string" || !move.forkSourceOwner.length)) ||
          (move.adopted !== undefined && !isRepoInventoryEntry(move.adopted))
        ) {
          throw new Error(`corrupt reorganize journal; invalid move in ${journalPath}`);
        }
        workspacePath(root, move.from);
        workspacePath(root, move.to);
        if (move.tmpPath) workspacePath(root, move.tmpPath);
      }
      return parsed as ReorganizeJournal;
    }
    throw new Error(`corrupt reorganize journal; inspect or delete ${journalPath}`);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("corrupt reorganize journal")) {
      throw err;
    }
    throw new Error(
      `corrupt reorganize journal; inspect or delete ${journalPath} (${firstErrorLine(err)})`,
    );
  }
}

export function deleteReorganizeJournal(root: string, env?: EnvLike): void {
  const journalPath = findReorganizeJournal(root, env);
  const legacy = legacyStatePath(root, "reorganize-journal.json", env);
  try {
    if (
      legacy !== null &&
      legacy !== journalPath &&
      existsSync(legacy) &&
      readFileSync(legacy).equals(readFileSync(journalPath))
    )
      unlinkSync(legacy);
    if (existsSync(journalPath)) unlinkSync(journalPath);
  } catch {
    /* best effort */
  }
}
