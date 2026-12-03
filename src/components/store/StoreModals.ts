import { firstErrorLine } from "../../services/cloner.ts";
import { GistCheckoutMissingError } from "../../services/gistGit.ts";
import {
  type AppEntry,
  launchAppInDirectory,
  repoLaunchDirectory,
  resolveAppEntry,
  resolveRepoRef,
} from "../../services/launcher.ts";
import { loadWorkspace } from "../../services/workspace.ts";
import {
  findTrackedEntryInRoot,
  performCreateWorktree,
  performOpenWorktreeModal,
  performRemoveWorktree,
  performSubmitAlias,
  resolveCurrentAliasFor,
} from "./modalWorkflows.ts";
import { StorePages } from "./StorePages.ts";
import type { OpenAppModal, OpenLocation } from "./types.ts";

export class StoreModals extends StorePages {
  private async openLocation(root: string, { target, key }: OpenAppModal): Promise<OpenLocation> {
    try {
      if (target === "gist") return { path: await this.gistService().localPath(key, true) };
      const match = resolveRepoRef(await loadWorkspace(root), key);
      if (!match) throw new Error(`Repository not tracked: ${key}`);
      return { path: repoLaunchDirectory(root, match.dir) };
    } catch (error) {
      const missingGist = error instanceof GistCheckoutMissingError;
      const canSync = missingGist && this.hasGistSession();
      return {
        error:
          missingGist && !canSync ? "Sign in to GitHub to clone this Gist" : firstErrorLine(error),
        canSync,
      };
    }
  }

  openOpenModal = async (
    key: string,
    target: "repository" | "gist" = "repository",
  ): Promise<void> => {
    const operation = this.workspaceOperation("openOpenModal");
    const modal: OpenAppModal = {
      type: "open",
      key,
      target,
      apps: null,
      location: null,
      busy: false,
    };
    try {
      this.openModal(modal);
      const [location, discovery] = await Promise.all([
        this.openLocation(operation.root, modal),
        this.deps.detectAppsFn({ env: process.env, includeUnavailable: true }).then(
          (apps) => ({ apps, error: null }),
          (error) => ({ apps: [], error: firstErrorLine(error) }),
        ),
      ]);
      if (this.state.modal === modal) {
        operation.set({
          modal: { ...modal, apps: discovery.apps, location },
          modalError: discovery.error,
        });
      }
    } finally {
      operation.finish();
    }
  };

  resolveOpenApp = (query: string) => this.deps.resolveAppFn(query);

  syncGistForOpen = async (): Promise<void> => {
    const modal = this.state.modal;
    if (
      modal?.type !== "open" ||
      modal.target !== "gist" ||
      modal.busy ||
      !modal.location ||
      !("canSync" in modal.location && modal.location.canSync)
    )
      return;
    const operation = this.workspaceOperation("syncGistForOpen");
    const pending = { ...modal, busy: true };
    this.set({ modal: pending, modalError: null });
    try {
      const [result] = await this.gistService().sync([modal.key]);
      if (result?.error) throw new Error(result.error);
      operation.set({ gistCheckoutRevision: this.state.gistCheckoutRevision + 1 });
      if (operation.current() && this.state.modal === pending)
        await this.openOpenModal(modal.key, "gist");
    } catch (error) {
      if (this.state.modal === pending) operation.set({ modal, modalError: firstErrorLine(error) });
    } finally {
      operation.finish();
    }
  };

  currentAliasFor = (key: string): Promise<string | null> =>
    resolveCurrentAliasFor(this.rootValue, key);

  openAliasModal = async (key: string): Promise<void> => {
    const operation = this.workspaceOperation("openAliasModal");
    const openModal: typeof this.openModal = (modal) => {
      if (operation.current()) this.openModal(modal);
    };
    try {
      openModal({ type: "alias", key, prefill: (await this.currentAliasFor(key)) ?? "" });
    } finally {
      operation.finish();
    }
  };

  submitAlias = async (key: string, alias: string): Promise<boolean> => {
    if (this.operations.has("submitAlias")) return false;
    const operation = this.workspaceOperation("submitAlias");
    const { set: update } = operation;
    try {
      const res = await performSubmitAlias(operation.root, key, alias);
      if (!res.ok) {
        update({ modalError: res.error });
        return false;
      }
      if (operation.current()) await this.refreshLocalState();
      if (operation.current()) this.closeModal();
      return true;
    } finally {
      operation.finish();
    }
  };

  openWorktreeModal = async (key: string): Promise<void> => {
    const operation = this.workspaceOperation("openWorktreeModal");
    const { set: update } = operation;
    const openModal: typeof this.openModal = (modal) => {
      if (operation.current()) this.openModal(modal);
    };
    try {
      const pending = { type: "worktree", key, worktrees: [], loading: true, error: null } as const;
      openModal(pending);
      try {
        const worktrees = await performOpenWorktreeModal(operation.root, key);
        if (this.state.modal === pending) {
          update({ modal: { type: "worktree", key, worktrees, loading: false, error: null } });
        }
      } catch (error) {
        if (this.state.modal === pending) {
          update({
            modal: {
              type: "worktree",
              key,
              worktrees: [],
              loading: false,
              error: firstErrorLine(error),
            },
          });
        }
      }
    } finally {
      operation.finish();
    }
  };

  createWorktree = async (
    key: string,
    branch: string,
    targetPath?: string,
    newBranch = false,
  ): Promise<{ ok: boolean; message: string }> => {
    if (this.operations.has("createWorktree"))
      return { ok: false, message: "operation already running" };
    const operation = this.workspaceOperation("createWorktree");
    try {
      const modal = this.state.modal;
      const res = await performCreateWorktree(operation.root, key, branch, targetPath, newBranch);
      if (res.ok) {
        if (modal?.type === "worktree" && this.state.modal === modal) {
          await this.openWorktreeModal(key);
        }
        if (operation.current()) await this.refreshLocalState();
      }
      return res;
    } finally {
      operation.finish();
    }
  };

  removeWorktree = async (
    key: string,
    targetPath: string,
    force = false,
  ): Promise<{ ok: boolean; message: string }> => {
    if (this.operations.has("removeWorktree"))
      return { ok: false, message: "operation already running" };
    const operation = this.workspaceOperation("removeWorktree");
    try {
      const modal = this.state.modal;
      const res = await performRemoveWorktree(operation.root, key, targetPath, force);
      if (res.ok) {
        if (modal?.type === "worktree" && this.state.modal === modal) {
          await this.openWorktreeModal(key);
        }
        if (operation.current()) await this.refreshLocalState();
      }
      return res;
    } finally {
      operation.finish();
    }
  };

  runOpenApp = async (
    app: AppEntry | string,
    suspend?: (run: () => Promise<number>) => Promise<void>,
  ): Promise<number> => {
    const modal = this.state.modal;
    if (modal?.type !== "open" || modal.busy) return 1;
    const operation = this.workspaceOperation("runOpenApp");
    const pending = { ...modal, busy: true };
    this.set({ modal: pending, modalError: null });
    try {
      const resolved =
        typeof app === "string" ? await this.resolveOpenApp(app) : resolveAppEntry(app);
      if (!resolved) throw new Error(`Application unavailable: ${app}`);
      if (resolved.unavailable) throw new Error(resolved.unavailable);
      if (!operation.current() || this.state.modal !== pending) return 1;
      const location = await this.openLocation(operation.root, modal);
      if (!operation.current() || this.state.modal !== pending) return 1;
      if ("error" in location) {
        operation.set({ modal: { ...modal, location } });
        return 1;
      }
      const launch = () => launchAppInDirectory(location.path, resolved, this.deps.spawnImpl);
      if (resolved.interaction !== "desktop" && suspend) {
        let code = 1;
        this.closeModal();
        await suspend(async () => {
          if (operation.current()) code = await launch();
          return code;
        });
        return code;
      }
      const code = await launch();
      if (this.state.modal === pending && operation.current()) {
        if (code !== 0)
          operation.set({
            modal,
            modalError: `${resolved.label ?? resolved.name} exited with code ${code}`,
          });
        else this.closeModal();
      }
      return code;
    } catch (error) {
      if (this.state.modal === pending) operation.set({ modal, modalError: firstErrorLine(error) });
      return 1;
    } finally {
      operation.finish();
    }
  };

  openMoveModal = async (key: string): Promise<void> => {
    const operation = this.workspaceOperation("openMoveModal");
    const { set: update } = operation;
    const openModal: typeof this.openModal = (modal) => {
      if (operation.current()) this.openModal(modal);
    };
    try {
      let prefill: string | null = null;
      try {
        prefill = (await findTrackedEntryInRoot(operation.root, key))?.relativePath ?? null;
      } catch {}
      update({ movePrefill: prefill });
      openModal({ type: "move", key });
    } finally {
      operation.finish();
    }
  };
}
