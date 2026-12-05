import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { appConfigDir, type EnvLike } from "./config.ts";
import { writeFileAtomic } from "./fsUtils.ts";

export interface ProjectStarCache {
  read(account?: string): Promise<string | null>;
  remember(account: string): Promise<void>;
}

/** Keep confirmed stars across CLI and TUI sessions without storing the token. */
export function createProjectStarCache(token: string, env: EnvLike): ProjectStarCache {
  const directory = appConfigDir(env);
  const key = createHash("sha256").update(token).digest("hex");
  const file = path.join(directory, `project-star-${key}.json`);

  return {
    async read(account) {
      try {
        const value: { account?: unknown; starred?: unknown } | null = JSON.parse(
          await readFile(file, "utf8"),
        );
        if (
          value?.starred === true &&
          typeof value.account === "string" &&
          value.account.trim() !== "" &&
          (account === undefined || value.account.toLowerCase() === account.toLowerCase())
        ) {
          return value.account;
        }
      } catch {
        // A missing or unreadable record falls back to GitHub.
      }
      return null;
    },
    async remember(account) {
      try {
        await mkdir(directory, { recursive: true, mode: 0o700 });
        await writeFileAtomic(file, `${JSON.stringify({ account, starred: true })}\n`, 0o600);
      } catch {
        // A filesystem error should still allow the verified GitHub result to be shown.
      }
    },
  };
}
