import { existsSync } from "node:fs";
import path from "node:path";
import type { EnvLike } from "./config.ts";
import type { AppEntry, WhichImpl } from "./launcher.ts";

export const REPO_DIR_ARG = "{repoDir}";

interface PlatformLaunchOptions {
  env: EnvLike;
  platform: NodeJS.Platform;
  interactive: boolean;
  which: WhichImpl;
}

export async function systemLaunchTarget(
  name: string,
  { env, platform, interactive, which }: PlatformLaunchOptions,
): Promise<AppEntry | null> {
  const desktop =
    platform === "linux"
      ? Boolean(env.DISPLAY || env.WAYLAND_DISPLAY)
      : !env.SSH_CONNECTION && (platform !== "win32" || env.SESSIONNAME !== "Services");
  if (name === "file-manager") {
    const opener =
      platform === "darwin" ? "/usr/bin/open" : platform === "win32" ? "explorer.exe" : "xdg-open";
    const windows = env.SystemRoot ?? env.WINDIR;
    const explorer = platform === "win32" && windows ? path.win32.join(windows, opener) : null;
    const command = desktop
      ? explorer && existsSync(explorer)
        ? explorer
        : await which(opener)
      : null;
    return command
      ? {
          name,
          command,
          label: "Open in file manager",
          category: "System",
          interaction: "desktop",
          args: [REPO_DIR_ARG],
        }
      : null;
  }
  if (name !== "terminal") return null;
  const choices: ReadonlyArray<readonly [string, readonly string[]]> =
    platform === "win32"
      ? [["wt.exe", ["--window", "new", "new-tab", "--startingDirectory", REPO_DIR_ARG]]]
      : platform === "darwin"
        ? [["/usr/bin/open", ["-a", "Terminal", REPO_DIR_ARG]]]
        : [
            ["ptyxis", ["--new-window", "--working-directory", REPO_DIR_ARG]],
            ["gnome-terminal", ["--window", "--working-directory", REPO_DIR_ARG]],
            ["konsole", ["--workdir", REPO_DIR_ARG]],
            ["xfce4-terminal", ["--window", "--working-directory", REPO_DIR_ARG]],
          ];
  if (desktop) {
    for (const [candidate, args] of choices) {
      const command = await which(candidate);
      if (command)
        return {
          name,
          command,
          args: [...args],
          label: "Open in terminal",
          category: "System",
          interaction: "desktop",
        };
    }
  }
  if (!interactive) return null;
  const command =
    platform === "win32"
      ? ((await which(env.ComSpec ?? env.COMSPEC ?? "cmd.exe")) ?? (await which("cmd.exe")))
      : ((env.SHELL ? await which(env.SHELL) : null) ?? (await which("/bin/sh")));
  return command
    ? {
        name,
        command,
        args: [],
        label: "Open in terminal (current)",
        category: "System",
        interaction: "attached",
      }
    : null;
}

export function unavailableLaunchTarget(name: string): string | null {
  const target = name.toLowerCase();
  if (target === "terminal")
    return "No supported graphical terminal or interactive shell is available.";
  if (target === "file-manager") return "No file manager is available in this desktop session.";
  return null;
}
