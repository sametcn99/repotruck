import type { CustomPreset, PresetRef } from "../../presets/index.ts";
import type { AuthInfo } from "../../services/auth.ts";
import type {
  CodeSearchMatch,
  CodeSearchResult,
  SearchCodeOptions,
} from "../../services/codeSearch.ts";
import type { EnvLike, RepotruckConfig } from "../../services/config.ts";
import type { createRepository } from "../../services/creator.ts";
import type { DoctorCheck } from "../../services/doctor.ts";
import type { CreateRepoOptions, GitHubRepoReader, RepoInfo } from "../../services/github.ts";
import type { DetailedGitStatus } from "../../services/gitState.ts";
import type { AppEntry, ResolvedApp, SpawnImpl } from "../../services/launcher.ts";
import type {
  archiveRepository,
  deleteRepository,
  forgetRepository,
} from "../../services/lifecycle.ts";
import type { moveRepository } from "../../services/mover.ts";
import type { ReorganizeResult, reorganizeWorkspace } from "../../services/reorganizer.ts";
import type { RunInReposOptions, RunInReposResult } from "../../services/runner.ts";
import type { cloneSingleRepository } from "../../services/singleCloner.ts";
import type { WorkspaceStatsOutput } from "../../services/stats.ts";
import type { UpdateCheckResult, UpdateState } from "../../services/updater.ts";
import type { SyncReposOptions, SyncReposResult } from "../../services/workspace.ts";
import type {
  listWorkspaces,
  removeWorkspace,
  WorkspaceListing,
} from "../../services/workspaceRegistry.ts";
import type { RepoWorktreeDetail } from "../../services/worktree.ts";
import type { ThemeName } from "../theme.ts";
import type { PreviewTreeEntry } from "../windowing.ts";

export type FocusRegion = "sidebar" | "list" | "status";

export type StatusPhase = "CLONING" | "PULLING" | "DONE" | "FAILED";

export interface MouseEventPayload {
  button: number;
  x: number;
  y: number;
  type?: string;
  scroll?: { direction?: string; delta?: number };
  modifiers?: { shift?: boolean; ctrl?: boolean; alt?: boolean };
}

export interface MouseCallbacks {
  onQuit?: () => void;
}

export interface StatusEntry {
  id: number;
  key: string;
  phase: StatusPhase;
  message?: string;
}

/**
 * Transient feedback line above the footer. Full-page views have no Status
 * Panel, so `pushStatus` mirrors user-facing results here while the cockpit
 * is not on screen; the toast auto-dismisses after a short delay.
 */
export interface ToastEntry {
  id: number;
  phase: StatusPhase;
  message: string;
}

export interface FiltersState {
  active: boolean;
  forks: boolean;
  archived: boolean;
}

export type HealthFilter =
  | "all"
  | "dirty"
  | "ahead"
  | "behind"
  | "pinned"
  | "local"
  | "uncloned"
  | "missing"
  | "tracked";

export const HEALTH_FILTERS: readonly HealthFilter[] = [
  "all",
  "dirty",
  "ahead",
  "behind",
  "pinned",
  "local",
  "uncloned",
];

export type RightPaneTab = "activity" | "inspector" | "health";

/**
 * Full-screen views of the dashboard shell. The cockpit is the classic
 * three-pane layout; every other id is a dedicated page reachable from the
 * Views menu, the `v`-prefix keys, `[`/`]` cycling, or the command palette.
 */
export type ViewId =
  | "home"
  | "cockpit"
  | "sync"
  | "gists"
  | "resolve"
  | "discover"
  | "scan"
  | "status"
  | "search"
  | "stats"
  | "changelog"
  | "run"
  | "presets"
  | "profiles"
  | "trash"
  | "worktree"
  | "agents"
  | "settings"
  | "about"
  | "log";

export type OmnibarMode = "commands" | "symbols" | "github" | "runner";

export interface ContextMenuState {
  key: string;
}

/** Non-blocking GitHub device-flow login state (`repotruck auth login`). */
export interface DeviceFlowState {
  loading: boolean;
  verificationUri: string | null;
  userCode: string | null;
  waiting: boolean;
  error: string | null;
}

/** Thin confirmation rendered above views and modals (y/n). */
export interface DialogState {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
}

export interface OmnibarCommandItem {
  id: string;
  label: string;
  category?: string;
  shortcut?: string;
  detail?: string;
  keywords?: string;
}

export type WorkspaceMaintenanceKind =
  | "scan"
  | "instructions"
  | "code-index"
  | "backup"
  | "trash-empty";

export type CreateStep = "name" | "source" | "org" | "path" | "description" | "visibility";

export interface CreateDraft {
  name: string;
  path: string;
  isPrivate: boolean;
  description?: string;
  fromDir?: string;
  org?: string;
}

export type SortKey = "default" | "name" | "language" | "updatedAt" | "stars" | "dirty";

export const SORT_CYCLE: readonly SortKey[] = ["default", "name", "language", "updatedAt"];

export interface RepoLocalHealth {
  tracked: boolean;
  relativePath: string | null;
  alias: string | null;
  pinned: boolean;
  custom: boolean;
  missing: boolean;
  dirty: boolean;
  ahead: number;
  behind: number;
  branch: string | null;
  worktree: boolean;
  gitChecked?: boolean;
  conflict?: boolean;
}

export interface InspectorState {
  key: string;
  loading: boolean;
  tracked: boolean;
  relativePath: string | null;
  alias: string | null;
  pinned: boolean;
  missing: boolean;
  worktree: boolean;
  details: DetailedGitStatus | null;
}

export interface HealthPanelData {
  loading: boolean;
  stats: WorkspaceStatsOutput | null;
  trashCount: number;
  trashBytes: number;
  checks: readonly DoctorCheck[];
}

export type ModalState =
  | null
  | { type: "clone" }
  | { type: "move"; key: string }
  | { type: "workspaces"; recordsPath: string }
  | { type: "workspaceAdd" }
  | { type: "create"; step: CreateStep; draft: CreateDraft }
  | OpenAppModal
  | { type: "alias"; key: string; prefill: string }
  | { type: "preview"; entries: readonly PreviewTreeEntry[]; includeGists?: boolean }
  | { type: "root"; effective: string; fromOverride: boolean }
  | { type: "search"; initial: string }
  | { type: "help" }
  | { type: "detail"; key: string }
  | { type: "confirmDelete"; key: string; absPath: string; keys?: readonly string[] }
  | { type: "confirmUntrack"; key: string; keys?: readonly string[] }
  | { type: "confirmArchive"; key: string; keys?: readonly string[] }
  | {
      type: "reorganize";
      current: PresetRef;
      target: PresetRef;
      keepCustom: boolean;
      scan: boolean;
      preview: ReorganizeResult | null;
    }
  | {
      type: "worktree";
      key: string;
      worktrees: readonly RepoWorktreeDetail[];
      loading: boolean;
      error: string | null;
    }
  | {
      type: "omnibar";
      mode: OmnibarMode;
      query: string;
    }
  | {
      type: "commandForm";
      specId: string;
    }
  | {
      type: "deviceFlow";
    }
  | {
      type: "confirmPermanentDelete";
      key: string;
    };

export type OpenLocation = { path: string } | { error: string; canSync: boolean };

export interface OpenAppModal {
  type: "open";
  key: string;
  target: "repository" | "gist";
  apps: AppEntry[] | null;
  location: OpenLocation | null;
  busy: boolean;
}

export interface GistListPosition {
  query: string;
  cursor: number;
}

export type GistFilter = "all" | "local-untracked" | "account-untracked";
type DashboardValue<T> = T | "unavailable" | null;

export interface DashboardData {
  localRepos: DashboardValue<number>;
  localGists: DashboardValue<{
    local: number;
    missing: number;
    untracked: number;
    invalid: number;
  }>;
  accountGists: DashboardValue<number>;
  reorganize: DashboardValue<boolean>;
  backups: DashboardValue<{ total: number; latest: string | null }>;
}

export interface StoreSnapshot {
  phase: "loading" | "ready" | "error";
  errorMessage: string | null;
  offline: boolean;
  themeName: ThemeName;
  userLogin: string | null;
  authMethod: string | null;
  includeWorkspace: boolean;
  includePersonal: boolean;
  orgs: readonly string[];
  selectedOrgs: ReadonlySet<string>;
  repos: readonly RepoInfo[];
  filteredRepos: readonly RepoInfo[];
  filters: FiltersState;
  healthFilter: HealthFilter;
  localHealth: ReadonlyMap<string, RepoLocalHealth>;
  gitHealthLoading: boolean;
  dashboardInventory: number | null;
  dashboard: DashboardData;
  gistFilter: GistFilter;
  gistPosition: GistListPosition;
  gistCheckoutRevision: number;
  pinnedCount: number;
  sortKey: SortKey;
  sortDescending: boolean;
  search: string | null;
  selected: ReadonlySet<string>;
  statuses: readonly StatusEntry[];
  statusScroll: number;
  rightPaneTab: RightPaneTab;
  inspector: InspectorState | null;
  detailData: { key: string; local: import("./repoDetail.ts").DetailLocal | null } | null;
  healthData: HealthPanelData | null;
  statusMatrix: StatusMatrixData | null;
  codeSearchPage: CodeSearchPageState | null;
  runConsole: RunConsoleState | null;
  statsPage: StatsPageState | null;
  trashPage: TrashPageState | null;
  settingsPage: SettingsPageState | null;
  syncCenter: SyncCenterState | null;
  discoverPage: DiscoverPageState | null;
  changelogPage: ChangelogPageState | null;
  scanPage: ScanPageState | null;
  worktreePage: WorktreePageState | null;
  projectStar: ProjectStarState;
  omnibarLoading: boolean;
  omnibarSymbols: readonly CodeSearchMatch[];
  omnibarGithubRepos: readonly RepoInfo[];
  preset: PresetRef;
  workspacePreset: PresetRef;
  customPresets: readonly CustomPreset[];
  profiles: Record<string, string[]>;
  focus: FocusRegion;
  navFocused: boolean;
  navCursor: number;
  view: ViewId;
  modal: ModalState;
  dialog: DialogState | null;
  contextMenu: ContextMenuState | null;
  deviceFlow: DeviceFlowState | null;
  modalError: string | null;
  cursor: number;
  sidebarCursor: number;
  workspaces: readonly WorkspaceListing[];
  movePrefill: string | null;
  updateToast: { version: string } | null;
  /** Transient action feedback (copies, restores, scans…) — see ToastEntry. */
  toast: ToastEntry | null;
  running: boolean;
  /** Background tasks tracked by the task model (MCP server, run console…). */
  activeTaskCount: number;
  root: string;
  lastSync: string | null;
  canUndo: boolean;
}

import type { WorkspaceBackupEntry } from "../../services/backups.ts";
import type { GistSession } from "../../services/gists.ts";
import type { RemoteRepoHealth } from "../../services/github.ts";
import type { HealthScoreResult } from "../../services/healthScore.ts";
import type { RepoStatusLine } from "../../services/lifecycle.ts";
import type { ProjectStarCache } from "../../services/projectStarCache.ts";
import type { RunRepoResult } from "../../services/runner.ts";
import type { TrashEntry } from "../../services/trash.ts";

export interface GithubClient extends GitHubRepoReader, GistSession {
  getUserLogin(): Promise<string>;
  getActiveOrgs(): Promise<string[]>;
  listUserRepos(): Promise<RepoInfo[]>;
  listOrgRepos(org: string): Promise<RepoInfo[]>;
  createRepo(name: string, options: CreateRepoOptions): Promise<RepoInfo>;
  archiveRepo?(owner: string, name: string): Promise<RepoInfo>;
  searchRepos?(query: string, limit: number): Promise<RepoInfo[]>;
  getRepoRemoteHealth?(owner: string, name: string): Promise<RemoteRepoHealth>;
  readonly projectStarCache?: ProjectStarCache;
  isProjectStarred?(signal?: AbortSignal): Promise<boolean>;
  starProject?(signal?: AbortSignal): Promise<void>;
}

export interface ProjectStarState {
  status: "idle" | "checking" | "available" | "submitting" | "starred" | "error" | "unavailable";
  message: string | null;
}

export interface CodeSearchPageState {
  loading: boolean;
  pattern: string;
  mode: "sym" | "text" | "re";
  kind: string;
  lang: string;
  limit: number;
  offline: boolean;
  matches: readonly CodeSearchMatch[];
}

export interface RunConsoleState {
  running: boolean;
  command: string;
  scope: "selection" | "pinned" | "all" | "profile";
  profile: string;
  concurrency: number;
  results: readonly RunRepoResult[];
  skipped: readonly { key: string; message: string }[];
}

export interface StatsPageState {
  loading: boolean;
  stats: WorkspaceStatsOutput | null;
  health: HealthScoreResult | null;
  checks: readonly DoctorCheck[];
}

export interface SyncCenterState {
  scope: string;
  includeGists?: boolean;
  limit: number;
  concurrency: number;
  depth: number;
  blobless: boolean;
  stash: boolean;
  divergence: "fail" | "rebase" | "reset" | "skip";
  include: string;
  exclude: string;
  watchSeconds: number;
  running: boolean;
}

export interface DiscoverPageState {
  query: string;
  limit: number;
  depth: number;
  blobless: boolean;
  loading: boolean;
  results: readonly import("../../services/github.ts").RepoInfo[];
  selected: ReadonlySet<string>;
}

export interface ChangelogPageState {
  markdown: string;
}

export interface ScanPageState {
  unregistered: readonly string[];
}

export interface WorktreePageState {
  rows: readonly { repo: string; branch: string | null; path: string }[];
}

export interface SettingsPageState {
  settings: import("../../services/settings.ts").RepotruckSettings | null;
  authMethod: string | null;
  userLogin: string | null;
}

export interface TrashPageState {
  trash: readonly TrashEntry[];
  backups: readonly WorkspaceBackupEntry[];
}

/** Status Matrix page slice (`status` / `status -D --remote`). */
export interface StatusMatrixData {
  loading: boolean;
  remote: boolean;
  lastSync: string | null;
  repos: readonly RepoStatusLine[];
}

export interface StoreDeps {
  restoreTrashFn?: typeof import("../../services/trash.ts").restoreTrashEntry;
  restoreSnapshotFn?: typeof import("../../services/workspaceRegistry.ts").restoreWorkspaceSnapshot;
  maintenanceFn?: typeof import("./lifecycleActions.ts").performWorkspaceMaintenanceAction;
  auth?: () => Promise<AuthInfo>;
  github?: (token: string, baseUrl?: string) => GithubClient;
  cloneSingle?: typeof cloneSingleRepository;
  sync?: (options: SyncReposOptions) => Promise<SyncReposResult>;
  move?: typeof moveRepository;
  create?: typeof createRepository;
  forget?: typeof forgetRepository;
  deleteRepo?: typeof deleteRepository;
  archiveRepoFn?: typeof archiveRepository;
  reorganize?: typeof reorganizeWorkspace;
  searchCodeFn?: (options: SearchCodeOptions) => Promise<CodeSearchResult>;
  runInReposFn?: (options: RunInReposOptions) => Promise<RunInReposResult>;
  workspaceStatusFn?: typeof import("../../services/lifecycle.ts").workspaceStatus;
  beginDeviceLoginFn?: typeof import("../../services/auth.ts").beginDeviceLogin;
  listWorkspacesFn?: typeof listWorkspaces;
  removeWorkspaceFn?: typeof removeWorkspace;
  detectAppsFn?: (options: { env?: EnvLike; includeUnavailable?: boolean }) => Promise<AppEntry[]>;
  resolveAppFn?: (name: string) => Promise<ResolvedApp | null>;
  spawnImpl?: SpawnImpl;
  /** Directory move used by undo; injectable for tests. */
  moveDirImpl?: (source: string, dest: string) => void;
  updater?: () => Promise<UpdateCheckResult>;
  readUpdateStateFn?: () => Promise<UpdateState>;
  persistDismissedVersion?: (version: string) => Promise<void>;
  now?: () => string;
}

export interface DeletedUndoItem {
  key: string;
  relativePath: string;
  trashPath: string;
}

/** Reversible dashboard actions; undo (z) walks this stack newest-first. */
export type UndoAction =
  | { type: "move"; key: string; from: string; to: string; config: RepotruckConfig }
  | {
      type: "delete";
      key: string;
      relativePath: string;
      trashPath: string;
      config: RepotruckConfig;
      batch?: readonly DeletedUndoItem[];
    };

export const UNDO_STACK_CAP = 10;

export const STATUSES_CAP = 300;

/** How long a transient toast stays on screen before auto-dismissing. */
export const TOAST_MS = 2500;
export const TOAST_FAILED_MS = 5000;

export const STATUS_VIEW_ROWS = 12;

export const FOCUS_ORDER: readonly FocusRegion[] = ["sidebar", "list", "status"];

export type SidebarRow =
  | { kind: "workspace" | "personal"; label: string; checked: boolean }
  | { kind: "org"; org: string; label: string; checked: boolean }
  | { kind: "preset"; label: string; checked: false }
  | { kind: "filter"; key: keyof FiltersState; label: string; checked: boolean };
