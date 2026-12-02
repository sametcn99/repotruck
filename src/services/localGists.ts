import { readdir } from "node:fs/promises";
import { createCloneLimiter } from "./cloner.ts";
import type { EnvLike } from "./config.ts";
import { GIST_ID_PATTERN } from "./gistApi.ts";
import { GIST_CHECKOUT_DIR, GistGit } from "./gistGit.ts";
import { workspacePath } from "./workspacePaths.ts";
import { legacyStatePath } from "./workspaceState.ts";

export async function listLocalGistCheckouts(root: string, env?: EnvLike, signal?: AbortSignal) {
  const candidates = new Set<string>();
  for (const directory of [
    workspacePath(root, GIST_CHECKOUT_DIR),
    legacyStatePath(root, "gists", env),
  ]) {
    if (directory === null) continue;
    try {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (entry.isDirectory() && GIST_ID_PATTERN.test(entry.name)) candidates.add(entry.name);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }

  const git = new GistGit(root, undefined, undefined, env);
  const limit = createCloneLimiter(4);
  return Promise.all(
    [...candidates].sort().map((id) =>
      limit(async () => {
        signal?.throwIfAborted();
        try {
          await git.localPath(id);
          return { id, valid: true };
        } catch {
          return { id, valid: false };
        }
      }),
    ),
  );
}
