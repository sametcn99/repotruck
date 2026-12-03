import { existsSync } from "node:fs";
import { listWorkspaceSnapshots } from "../../services/backups.ts";
import { listLocalGistCheckouts } from "../../services/localGists.ts";
import { findReorganizeJournal } from "../../services/reorganizeJournal.ts";
import { scanWorkspaceRepos } from "../../services/scanner.ts";
import { resolveGithubBaseUrl } from "../../services/settings.ts";
import { StoreAbout } from "./StoreAbout.ts";
import type { DashboardData, GistFilter, GistListPosition, HealthFilter } from "./types.ts";

export class StoreHome extends StoreAbout {
  refreshDashboardLocal = async (): Promise<void> => {
    const config = this.localConfig;
    if (!config) return;
    const operation = this.workspaceOperation("dashboard-local");
    const set = (data: Partial<DashboardData>) =>
      operation.set({ dashboard: { ...this.state.dashboard, ...data } });
    const load = async <K extends keyof DashboardData>(
      key: K,
      read: () => Promise<NonNullable<DashboardData[K]>>,
    ) => {
      try {
        set({ [key]: await read() });
      } catch {
        set({ [key]: "unavailable" });
      }
    };
    set({ localRepos: null, localGists: null, backups: null, reorganize: null });
    try {
      const tracked = new Set(config.gists?.map(({ id }) => id));
      const { root, signal } = operation;
      await Promise.all([
        load("localRepos", async () => {
          const host = new URL(await resolveGithubBaseUrl(process.env)).hostname.replace(
            /^api\./,
            "",
          );
          return (
            await scanWorkspaceRepos(root, config, [...new Set(["github.com", host])], signal)
          ).unregistered.length;
        }),
        load("localGists", async () => {
          const checkouts = await listLocalGistCheckouts(root, process.env, signal);
          const valid = checkouts.filter((entry) => entry.valid);
          const found = new Set(checkouts.map(({ id }) => id));
          return {
            local: valid.length,
            missing: [...tracked].filter((id) => !found.has(id)).length,
            untracked: valid.filter(({ id }) => !tracked.has(id)).length,
            invalid: checkouts.length - valid.length,
          };
        }),
        load("backups", async () => {
          const snapshots = await listWorkspaceSnapshots(root);
          return { total: snapshots.length, latest: snapshots[0]?.createdAt ?? null };
        }),
        load("reorganize", async () => existsSync(findReorganizeJournal(root))),
      ]);
    } finally {
      operation.finish();
    }
  };

  refreshDashboardAccount = async (): Promise<void> => {
    const github = this.github;
    const login = this.userLoginValue;
    const config = this.localConfig;
    if (this.state.phase !== "ready") return;
    const operation = this.workspaceOperation("dashboard-account");
    const set = (accountGists: DashboardData["accountGists"]) =>
      operation.set({ dashboard: { ...this.state.dashboard, accountGists } });
    try {
      if (this.state.offline || !github?.gists || !login || !config) {
        set("unavailable");
        return;
      }
      set(null);
      const tracked = new Set(config.gists?.map(({ id }) => id));
      const owned = await github.gists.list(
        login,
        AbortSignal.any([operation.signal, AbortSignal.timeout(12000)]),
      );
      if (this.github === github)
        set(new Set(owned.filter(({ id }) => !tracked.has(id)).map(({ id }) => id)).size);
    } catch {
      if (this.github === github) set("unavailable");
    } finally {
      operation.finish();
    }
  };

  openDashboardRepos = (healthFilter: HealthFilter = "all"): void => {
    this.recomputeVisible({
      filters: { active: true, forks: true, archived: true },
      includeWorkspace: true,
      search: null,
      healthFilter,
      cursor: 0,
      focus: "list",
    });
    this.setView("cockpit");
  };

  openDashboardGists = (gistFilter: GistFilter): void => {
    this.set({ gistFilter });
    this.setView("gists");
  };

  setGistPosition = (position: Partial<GistListPosition>): void => {
    this.set({ gistPosition: { ...this.state.gistPosition, ...position } });
  };

  refreshDashboard = async (): Promise<void> => {
    const root = this.rootValue;
    await this.refreshLocalState();
    if (root !== this.rootValue) return;
    await Promise.all([
      this.refreshDashboardLocal(),
      this.refreshDashboardAccount(),
      this.refreshProjectStar(),
    ]);
  };
}
