import { beginDeviceLogin, getAuthInfo } from "../../services/auth.ts";
import { searchCode } from "../../services/codeSearch.ts";
import { createRepository } from "../../services/creator.ts";
import { GitHubService } from "../../services/github.ts";
import { detectApps, resolveApp, type SpawnImpl } from "../../services/launcher.ts";
import {
  archiveRepository,
  deleteRepository,
  forgetRepository,
  workspaceStatus,
} from "../../services/lifecycle.ts";
import { moveDir, moveRepository } from "../../services/mover.ts";
import { reorganizeWorkspace } from "../../services/reorganizer.ts";
import { runInRepos } from "../../services/runner.ts";
import { cloneSingleRepository } from "../../services/singleCloner.ts";
import { restoreTrashEntry } from "../../services/trash.ts";
import { checkForUpdate, readUpdateState, writeUpdateState } from "../../services/updater.ts";
import { syncRepos } from "../../services/workspace.ts";
import {
  listWorkspaces,
  removeWorkspace,
  restoreWorkspaceSnapshot,
} from "../../services/workspaceRegistry.ts";
import { activeThemeName } from "../theme.ts";
import { performWorkspaceMaintenanceAction } from "./lifecycleActions.ts";
import type { DashboardData, RepoLocalHealth, StoreDeps, StoreSnapshot } from "./types.ts";

export type ResolvedStoreDeps = Required<Omit<StoreDeps, "spawnImpl">> &
  Pick<StoreDeps, "spawnImpl">;

export function buildStoreDeps(deps: StoreDeps = {}): ResolvedStoreDeps {
  return {
    restoreTrashFn: deps.restoreTrashFn ?? restoreTrashEntry,
    restoreSnapshotFn: deps.restoreSnapshotFn ?? restoreWorkspaceSnapshot,
    maintenanceFn: deps.maintenanceFn ?? performWorkspaceMaintenanceAction,
    auth: deps.auth ?? (() => getAuthInfo(process.env)),
    github:
      deps.github ??
      ((token: string, baseUrl?: string) =>
        new GitHubService(token, baseUrl !== undefined ? { baseUrl } : {})),
    cloneSingle: deps.cloneSingle ?? cloneSingleRepository,
    sync: deps.sync ?? syncRepos,
    move: deps.move ?? moveRepository,
    create: deps.create ?? createRepository,
    forget: deps.forget ?? forgetRepository,
    deleteRepo: deps.deleteRepo ?? deleteRepository,
    archiveRepoFn: deps.archiveRepoFn ?? archiveRepository,
    moveDirImpl: deps.moveDirImpl ?? moveDir,
    reorganize: deps.reorganize ?? reorganizeWorkspace,
    searchCodeFn: deps.searchCodeFn ?? searchCode,
    runInReposFn: deps.runInReposFn ?? runInRepos,
    workspaceStatusFn: deps.workspaceStatusFn ?? workspaceStatus,
    beginDeviceLoginFn: deps.beginDeviceLoginFn ?? beginDeviceLogin,
    listWorkspacesFn: deps.listWorkspacesFn ?? listWorkspaces,
    removeWorkspaceFn: deps.removeWorkspaceFn ?? removeWorkspace,
    detectAppsFn: deps.detectAppsFn ?? ((options) => detectApps(options)),
    resolveAppFn:
      deps.resolveAppFn ??
      ((name: string) => resolveApp(name, { env: process.env, validateCustom: true })),
    spawnImpl: deps.spawnImpl as SpawnImpl | undefined,
    updater: deps.updater ?? (() => checkForUpdate(process.env)),
    readUpdateStateFn: deps.readUpdateStateFn ?? (() => readUpdateState(process.env)),
    persistDismissedVersion:
      deps.persistDismissedVersion ??
      (async (version: string) => {
        const state = await readUpdateState(process.env);
        await writeUpdateState(process.env, { ...state, dismissedVersion: version });
      }),
    now: deps.now ?? (() => new Date().toISOString()),
  };
}

export function emptyDashboard(): DashboardData {
  return {
    localRepos: null,
    localGists: null,
    accountGists: null,
    reorganize: null,
    backups: null,
  };
}

export function buildInitialSnapshot(root: string): StoreSnapshot {
  return {
    phase: "loading",
    errorMessage: null,
    offline: false,
    themeName: activeThemeName(),
    userLogin: null,
    authMethod: null,
    includeWorkspace: true,
    includePersonal: true,
    orgs: [],
    selectedOrgs: new Set<string>(),
    repos: [],
    filteredRepos: [],
    filters: { active: true, forks: true, archived: true },
    healthFilter: "all",
    localHealth: new Map<string, RepoLocalHealth>(),
    gitHealthLoading: false,
    dashboardInventory: null,
    dashboard: emptyDashboard(),
    gistFilter: "all",
    gistPosition: { query: "", cursor: 0 },
    gistCheckoutRevision: 0,
    pinnedCount: 0,
    sortKey: "default",
    sortDescending: false,
    search: null,
    selected: new Set<string>(),
    statuses: [],
    statusScroll: 0,
    rightPaneTab: "activity",
    inspector: null,
    detailData: null,
    healthData: null,
    statusMatrix: null,
    codeSearchPage: null,
    runConsole: null,
    statsPage: null,
    trashPage: null,
    settingsPage: null,
    syncCenter: null,
    discoverPage: null,
    changelogPage: null,
    scanPage: null,
    worktreePage: null,
    projectStar: { status: "idle", message: null },
    omnibarLoading: false,
    omnibarSymbols: [],
    omnibarGithubRepos: [],
    preset: "categorized",
    workspacePreset: "categorized",
    customPresets: [],
    profiles: {},
    focus: "list",
    navFocused: false,
    navCursor: 0,
    view: "home",
    modal: null,
    dialog: null,
    contextMenu: null,
    deviceFlow: null,
    modalError: null,
    cursor: 0,
    sidebarCursor: 0,
    workspaces: [],
    movePrefill: null,
    updateToast: null,
    toast: null,
    running: false,
    activeTaskCount: 0,
    root,
    lastSync: null,
    canUndo: false,
  };
}
