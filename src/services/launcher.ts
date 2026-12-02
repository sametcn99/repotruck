import { spawn } from "node:child_process";
import { constants, existsSync } from "node:fs";
import { access, stat } from "node:fs/promises";
import path from "node:path";
import { migrateAppData } from "./appDataMigration.ts";
import { firstErrorLine } from "./cloner.ts";
import type { RepoInventoryEntry, RepotruckConfig } from "./config.ts";
import { appConfigDir, type EnvLike } from "./config.ts";
import { REPO_DIR_ARG, systemLaunchTarget } from "./platformLaunchers.ts";
import { isCmdShim, quoteForShell, resolveWindowsCommand } from "./shellQuote.ts";
import { workspacePath } from "./workspacePaths.ts";

export const APPS_FILENAME = "apps.json";

export type LaunchCategory = "System" | "Editors & IDEs" | "Agents" | "Git clients" | "Custom";
export type LaunchInteraction = "attached" | "desktop";

export interface AppEntry {
  name: string;
  command: string;
  args?: string[];
  label?: string;
  category?: LaunchCategory;
  interaction?: LaunchInteraction;
}

interface BuiltinApp extends AppEntry {
  alternates?: readonly string[];
  platforms?: readonly NodeJS.Platform[];
}

const editor = (name: string, command: string, alternates?: readonly string[]): BuiltinApp => ({
  name,
  command,
  alternates,
  args: [REPO_DIR_ARG],
  category: "Editors & IDEs",
  interaction: "desktop",
});
const agent = (name: string): BuiltinApp => ({ name, command: name, category: "Agents" });

export const BUILTIN_APPS: readonly BuiltinApp[] = [
  agent("claude"),
  agent("codex"),
  agent("gemini"),
  agent("aider"),
  editor("vscode", "code"),
  editor("cursor", "cursor"),
  editor("vscode-insiders", "code-insiders"),
  editor("vscodium", "codium"),
  editor("zed", "zed", ["zeditor"]),
  editor("idea", "idea", ["idea64.exe", "idea.sh"]),
  editor("pycharm", "pycharm", ["pycharm64.exe", "pycharm.sh"]),
  editor("webstorm", "webstorm", ["webstorm64.exe", "webstorm.sh"]),
  editor("rider", "rider", ["rider64.exe", "rider.sh"]),
  editor("sublime", "subl", ["sublime_text"]),
  { name: "neovim", command: "nvim", args: [REPO_DIR_ARG], category: "Editors & IDEs" },
  { name: "helix", command: "hx", args: [REPO_DIR_ARG], category: "Editors & IDEs" },
  agent("opencode"),
  agent("copilot"),
  {
    name: "github-desktop",
    command: "github",
    args: [REPO_DIR_ARG],
    category: "Git clients",
    platforms: ["win32", "darwin"],
    interaction: "desktop",
  },
  {
    name: "gitkraken",
    command: "gitkraken",
    args: [REPO_DIR_ARG],
    category: "Git clients",
    interaction: "desktop",
  },
];

export function appsFilePath(env?: EnvLike): string {
  return path.join(appConfigDir(env ?? process.env), APPS_FILENAME);
}

function isAppEntry(value: unknown): value is AppEntry {
  if (value === null || typeof value !== "object") return false;
  const entry = value as Partial<AppEntry>;
  return (
    typeof entry.name === "string" &&
    entry.name.length > 0 &&
    typeof entry.command === "string" &&
    entry.command.length > 0 &&
    (entry.args === undefined ||
      (Array.isArray(entry.args) && entry.args.every((item) => typeof item === "string")))
  );
}

export async function loadCustomApps(env?: EnvLike): Promise<AppEntry[]> {
  await migrateAppData(env);
  try {
    const { readFile } = await import("node:fs/promises");
    const raw = (await readFile(appsFilePath(env), "utf8")).replace(/^\uFEFF/, "");
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isAppEntry);
  } catch {
    return [];
  }
}

export type WhichImpl = (command: string) => Promise<string | null>;

export async function defaultWhich(
  command: string,
  env: EnvLike = process.env,
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  const paths = platform === "win32" ? path.win32 : path.posix;
  const direct = paths.isAbsolute(command);
  const directories = direct
    ? [""]
    : (env.PATH ?? env.Path ?? "").split(paths.delimiter).filter(Boolean);
  const extensions =
    platform === "win32" && !paths.extname(command)
      ? (env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";")
      : [""];
  for (const dir of directories) {
    for (const ext of extensions) {
      const candidate = direct ? command + ext : paths.join(dir, command + ext);
      try {
        await access(candidate, platform === "win32" ? constants.F_OK : constants.X_OK);
        if ((await stat(candidate)).isFile()) return candidate;
      } catch {
        // Continue through the user's PATH.
      }
    }
  }
  return null;
}

export interface DetectAppsOptions {
  whichImpl?: WhichImpl;
  customApps?: AppEntry[];
  env?: EnvLike;
  platform?: NodeJS.Platform;
  interactive?: boolean;
}

function launchOptions(options: DetectAppsOptions) {
  const {
    env = process.env,
    platform = process.platform,
    interactive = Boolean(process.stdin.isTTY),
  } = options;
  const which = options.whichImpl ?? ((command) => defaultWhich(command, env, platform));
  return { env, platform, interactive, which };
}

async function detectBuiltin(app: BuiltinApp, platform: NodeJS.Platform, which: WhichImpl) {
  if (app.platforms && !app.platforms.includes(platform)) return null;
  const { alternates, platforms: _platforms, ...entry } = app;
  for (const candidate of [entry.command, ...(alternates ?? [])]) {
    if ((await which(candidate)) !== null) return { ...entry, command: candidate };
  }
  return null;
}

export async function detectApps(options: DetectAppsOptions = {}): Promise<AppEntry[]> {
  const config = launchOptions(options);
  const custom = options.customApps ?? (await loadCustomApps(options.env));
  const reserved = new Set(custom.map((entry) => entry.name.toLowerCase()));
  const system = await Promise.all(
    ["file-manager", "terminal"]
      .filter((name) => !reserved.has(name))
      .map((name) => systemLaunchTarget(name, config)),
  );
  const builtins = await Promise.all(
    BUILTIN_APPS.filter((entry) => !reserved.has(entry.name)).map((entry) =>
      detectBuiltin(entry, config.platform, config.which),
    ),
  );
  return [...system, ...builtins]
    .filter((entry): entry is AppEntry => entry !== null)
    .concat(custom);
}

export interface ResolvedApp extends AppEntry {
  args: string[];
}

export type ResolveAppOptions = DetectAppsOptions;

function resolveAppEntry(entry: AppEntry): ResolvedApp {
  const executable = path
    .basename(entry.command)
    .replace(/\.(?:exe|cmd|bat)$/i, "")
    .toLowerCase();
  const opensFolder =
    executable === "code" || executable === "code-insiders" || executable === "cursor";
  return { ...entry, args: entry.args ?? (opensFolder ? [REPO_DIR_ARG] : []) };
}

export async function resolveApp(
  name: string,
  options: ResolveAppOptions = {},
): Promise<ResolvedApp | null> {
  const config = launchOptions(options);
  const custom = options.customApps ?? (await loadCustomApps(options.env));
  const target = name.toLowerCase();
  const customEntry = custom.find((item) => item.name.toLowerCase() === target);
  if (customEntry !== undefined) return resolveAppEntry(customEntry);
  if (target === "file-manager" || target === "terminal") {
    const entry = await systemLaunchTarget(target, config);
    return entry && resolveAppEntry(entry);
  }
  const builtin = BUILTIN_APPS.find((item) => item.name === target);
  if (builtin) {
    const entry = await detectBuiltin(builtin, config.platform, config.which);
    return entry && resolveAppEntry(entry);
  }
  return (await config.which(name)) !== null ? resolveAppEntry({ name, command: name }) : null;
}

export interface RepoRefMatch {
  entry: RepoInventoryEntry;
  dir: string;
}

export function resolveRepoRef(config: RepotruckConfig, ref: string): RepoRefMatch | null {
  const aliases = config.aliases ?? {};
  for (const [alias, target] of Object.entries(aliases)) {
    if (alias.toLowerCase() === ref.toLowerCase()) {
      const entry = config.repos.find(
        (item) => item.relativePath.toLowerCase() === target.toLowerCase(),
      );
      if (entry !== undefined) return { entry, dir: entry.relativePath };
    }
  }
  const byPath = config.repos.find((item) => item.relativePath.toLowerCase() === ref.toLowerCase());
  if (byPath !== undefined) return { entry: byPath, dir: byPath.relativePath };
  const [owner, name, ...rest] = ref.split("/");
  if (
    owner !== undefined &&
    owner.length > 0 &&
    name !== undefined &&
    name.length > 0 &&
    rest.length === 0
  ) {
    const byKey = config.repos.find(
      (item) =>
        item.owner.toLowerCase() === owner.toLowerCase() &&
        item.name.toLowerCase() === name.toLowerCase(),
    );
    if (byKey !== undefined) return { entry: byKey, dir: byKey.relativePath };
  }
  return null;
}

const ALIAS_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export interface AliasOpResult {
  ok: boolean;
  message: string;
  config: RepotruckConfig;
}

export function setAlias(config: RepotruckConfig, alias: string, ref: string): AliasOpResult {
  if (!ALIAS_PATTERN.test(alias)) {
    return {
      ok: false,
      message: `invalid alias: ${alias} (use letters, digits, dots, dashes, underscores; must start with a letter or digit)`,
      config,
    };
  }
  const match = resolveRepoRef(config, ref);
  if (match === null) {
    return { ok: false, message: `repository not found: ${ref}`, config };
  }
  const existing = config.aliases ?? {};
  const target = match.entry.relativePath;
  for (const [currentAlias, currentTarget] of Object.entries(existing)) {
    if (
      currentAlias.toLowerCase() === alias.toLowerCase() &&
      currentTarget.toLowerCase() !== target.toLowerCase()
    ) {
      return {
        ok: false,
        message: `alias "${alias}" is already used for ${currentTarget} — remove it first with: repotruck alias remove ${currentAlias}`,
        config,
      };
    }
  }
  const next: Record<string, string> = {};
  for (const [currentAlias, currentTarget] of Object.entries(existing)) {
    if (currentAlias.toLowerCase() === alias.toLowerCase()) continue;
    next[currentAlias] = currentTarget;
  }
  next[alias] = target;
  return {
    ok: true,
    message: `alias ${alias} -> ${target}`,
    config: { ...config, aliases: next },
  };
}

export function removeAlias(config: RepotruckConfig, alias: string): AliasOpResult {
  const existing = config.aliases ?? {};
  const found = Object.keys(existing).find((item) => item.toLowerCase() === alias.toLowerCase());
  if (found === undefined) {
    return { ok: false, message: `alias not found: ${alias}`, config };
  }
  const removed = existing[found]!;
  const next: Record<string, string> = {};
  for (const [currentAlias, currentTarget] of Object.entries(existing)) {
    if (currentAlias === found) continue;
    next[currentAlias] = currentTarget;
  }
  return {
    ok: true,
    message: `alias ${found} (${removed}) removed`,
    config: { ...config, aliases: next },
  };
}

export interface AliasListing {
  alias: string;
  target: string;
}

export function listAliases(config: RepotruckConfig): AliasListing[] {
  return Object.entries(config.aliases ?? {})
    .map(([alias, target]) => ({ alias, target }))
    .sort((a, b) => a.alias.localeCompare(b.alias));
}

export type OpenMode = "foreground" | "attached-resume";

export interface RunAppInRepoInput {
  root: string;
  config: RepotruckConfig;
  ref: string;
  app: ResolvedApp;
  mode: OpenMode;
  onBeforeResume?: () => void;
}

export interface SpawnRequest {
  command: string;
  args: string[];
  cwd: string;
}

export type SpawnImpl = (request: SpawnRequest) => Promise<number>;

export function defaultSpawnImpl(request: SpawnRequest): Promise<number> {
  const executable = resolveWindowsCommand(request.command, request.cwd);
  const attempt = (useShell: boolean): Promise<number> =>
    new Promise((resolve, reject) => {
      const command = useShell
        ? quoteForShell(executable, request.args, { cmdShim: isCmdShim(executable) })
        : executable;
      const args = useShell ? [] : request.args;
      const child = spawn(command, args, {
        cwd: request.cwd,
        stdio: "inherit",
        shell: useShell,
        windowsHide: false,
      });
      child.on("error", reject);
      child.on("exit", (code) => resolve(code ?? 1));
    });
  return attempt(process.platform === "win32" && isCmdShim(executable)).catch(
    async (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        return attempt(true);
      }
      throw error;
    },
  );
}

export async function launchAppInDirectory(
  directory: string,
  app: ResolvedApp,
  spawnImpl: SpawnImpl = app.interaction === "desktop" ? detachedSpawnImpl : defaultSpawnImpl,
): Promise<number> {
  return spawnImpl({
    command: app.command,
    args: (app.args ?? []).map((arg) => (arg === REPO_DIR_ARG ? directory : arg)),
    cwd: directory,
  });
}

export function detachedSpawnImpl(request: SpawnRequest): Promise<number> {
  const attempt = (useShell: boolean): Promise<number> =>
    new Promise((resolve, reject) => {
      const child = useShell
        ? spawn(quoteForShell(request.command, request.args), {
            cwd: request.cwd,
            stdio: "ignore",
            detached: true,
            shell: true,
            windowsHide: false,
          })
        : spawn(request.command, request.args, {
            cwd: request.cwd,
            stdio: "ignore",
            detached: true,
            windowsHide: false,
          });
      child.once("error", reject);
      child.once("spawn", () => {
        child.unref();
        resolve(0);
      });
    });
  return attempt(false).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") {
      return attempt(true);
    }
    throw error;
  });
}

export interface RunAppInRepoResult {
  ok: boolean;
  code: number | null;
  dir?: string;
  message?: string;
}

export async function runAppInRepo(
  input: RunAppInRepoInput,
  options: { spawnImpl?: SpawnImpl } = {},
): Promise<RunAppInRepoResult> {
  const match = resolveRepoRef(input.config, input.ref);
  if (match === null) {
    return { ok: false, code: 1, message: `repository not found: ${input.ref}` };
  }
  let repoDir: string;
  try {
    repoDir = await workspacePath(input.root, match.dir);
  } catch (error) {
    return { ok: false, code: 1, message: firstErrorLine(error) };
  }
  if (!existsSync(repoDir)) {
    return { ok: false, code: 1, dir: match.dir, message: `${match.dir} is not on disk` };
  }
  try {
    const code = await launchAppInDirectory(repoDir, input.app, options.spawnImpl);
    if (input.mode === "attached-resume") {
      input.onBeforeResume?.();
    }
    return { ok: code === 0, code, dir: match.dir };
  } catch (error) {
    if (input.mode === "attached-resume") {
      input.onBeforeResume?.();
    }
    return { ok: false, code: 1, dir: match.dir, message: firstErrorLine(error) };
  }
}
