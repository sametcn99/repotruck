import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Dashboard } from "../src/components/Dashboard.tsx";
import { Store } from "../src/components/store.ts";
import { writeWorkspaceSnapshot } from "../src/services/backups.ts";
import { detectApps, resolveApp, runAppInRepo } from "../src/services/launcher.ts";
import { writeReorganizeJournalAtomically } from "../src/services/reorganizeJournal.ts";
import { inventoryEntry, storeDeps, waitUntil, workspaceFixture } from "./helpers/hardening.ts";
import { settleRender, testRender } from "./helpers/render.tsx";

const local = "a".repeat(32);
const remote = "b".repeat(32);
const tracked = "c".repeat(32);
const remoteGistDescription = "Account-only Gist fixture";

function checkout(dir: string, origin: string) {
  mkdirSync(dir, { recursive: true });
  execFileSync("git", ["init", "-q", dir]);
  execFileSync("git", ["-C", dir, "remote", "add", "origin", origin]);
}

test("first view reports actionable workspace and Gist counts and shares Give star with About", async () => {
  const f = workspaceFixture();
  const previous = process.env.REPOTRUCK_CONFIG_DIR;
  process.env.REPOTRUCK_CONFIG_DIR = f.configDir;
  const auth = Promise.withResolvers<{ token: string; method: "gh-cli" }>();
  const base = storeDeps();
  let writes = 0;
  let starred = false;
  const store = new Store(f.root, {
    ...base,
    auth: () => auth.promise,
    github: (token) => ({
      ...base.github!(token),
      isProjectStarred: async () => starred,
      starProject: async () => {
        writes++;
        starred = true;
      },
      gists: {
        list: async () => [
          {
            id: remote,
            owner: "acme",
            public: false,
            files: [],
            description: remoteGistDescription,
            updatedAt: null,
            url: `https://gist.github.com/${remote}`,
          },
        ],
        get: async () => {
          throw new Error("unexpected get");
        },
        create: async () => {
          throw new Error("unexpected create");
        },
        edit: async () => {
          throw new Error("unexpected edit");
        },
        delete: async () => {
          throw new Error("unexpected delete");
        },
      },
    }),
  });
  try {
    f.config.gists = [{ id: tracked }];
    f.config.pinned = ["acme/api"];
    f.config.repos.push({ ...inventoryEntry("acme/source/missing"), name: "missing" });
    await f.save();
    await writeWorkspaceSnapshot(f.root, f.config, {
      env: f.env,
      now: () => new Date("2026-11-18T09:30:00.000Z"),
    });
    checkout(f.repoDir, "https://github.com/acme/api.git");
    checkout(path.join(f.root, "stray"), "https://github.com/acme/stray.git");
    checkout(path.join(f.root, "gists", local), `https://gist.github.com/${local}.git`);
    writeFileSync(path.join(f.repoDir, ".git", "MERGE_HEAD"), "fixture merge");
    writeReorganizeJournalAtomically(
      f.root,
      { version: 1, preset: "categorized", timestamp: new Date().toISOString(), moves: [] },
      f.env,
    );

    const ui = await testRender(
      <Dashboard store={store} onQuit={() => {}} onSuspendAndRun={async () => {}} />,
      { width: 120, height: 48 },
    );
    try {
      await waitUntil(() => store.getSnapshot().dashboardInventory === 1);
      await settleRender(ui);
      expect(store.getSnapshot().phase).toBe("loading");
      expect(store.getSnapshot().view).toBe("home");
      expect(ui.captureCharFrame()).toContain("2 tracked");

      auth.resolve({ token: "fixture", method: "gh-cli" });
      await waitUntil(
        () =>
          store.getSnapshot().dashboard.accountGists === 1 &&
          store.getSnapshot().projectStar.status === "available" &&
          store.getSnapshot().dashboard.localRepos === 1 &&
          store.getSnapshot().localHealth.get("acme/api")?.gitChecked === true,
      );
      await store.scanAndAdopt(false);
      store.dismissToast();
      await settleRender(ui);
      const frame = ui.captureCharFrame();
      expect(frame).toContain("Needs attention");
      expect(frame).toContain("1 missing checkout · Review");
      expect(frame).toContain("1 active Git operation · Review");
      expect(frame).toContain("Local untracked  1");
      expect(frame).toContain("Account untracked  1");
      expect(frame).toContain("Repotruck on GitHub");
      expect(frame).toContain("Pinned repositories");
      expect(frame).toContain("acme/api · Git operation");
      expect(frame).toContain("Workspace tools");
      expect(frame).toContain("Latest snapshot  2026-11-18 09:30 UTC");
      expect(frame).toContain("Recent activity");
      expect(frame).toContain("[scan] · scanned");
      const star = ui.renderer.root.findDescendantById("give-star")!;
      const repositories = ui.renderer.root.findDescendantById("repositories")!;
      expect(star.y).toBeLessThan(repositories.y);
      expect(star.x).toBeGreaterThan(repositories.x);
      await ui.mockMouse.click(star.x + 2, star.y);
      await waitUntil(() => store.getSnapshot().projectStar.status === "starred");
      expect(writes).toBe(1);
      starred = false;
      await settleRender(ui, async () => store.refreshProjectStar());
      ui.mockInput.pressKey("s");
      await waitUntil(() => store.getSnapshot().projectStar.status === "starred");
      expect(writes).toBe(2);
      await settleRender(ui);
      expect(ui.captureCharFrame()).toContain("Starred on GitHub");
      const pin = ui.renderer.root.findDescendantById("pinned-acme/api")!;
      await ui.mockMouse.click(pin.x + 2, pin.y);
      await settleRender(ui);
      expect(store.getSnapshot().modal).toEqual({ type: "detail", key: "acme/api" });
      await settleRender(ui, async () => store.closeModal());
      const missing = ui.renderer.root.findDescendantById("missing")!;
      await ui.mockMouse.click(missing.x + 2, missing.y);
      await settleRender(ui);
      expect(store.getSnapshot().view).toBe("cockpit");
      expect(store.getSnapshot().filteredRepos.map(({ name }) => name)).toEqual(["missing"]);
      async function waitForText(text: string) {
        const deadline = Date.now() + 3000;
        do {
          await settleRender(ui);
          if (ui.captureCharFrame().includes(text)) return;
        } while (Date.now() < deadline);
        throw new Error("Expected Gist row was not rendered");
      }
      await settleRender(ui, async () => store.openDashboardGists("local-untracked"));
      await waitForText(local);
      expect(ui.captureCharFrame()).not.toContain(remoteGistDescription);
      await settleRender(ui, async () => store.openDashboardGists("account-untracked"));
      await waitForText(remoteGistDescription);
      expect(ui.captureCharFrame()).not.toContain(local);

      store.setView("about");
      await settleRender(ui);
      expect(ui.captureCharFrame()).toContain("Thanks for your star");
      ui.mockInput.pressEscape();
      await settleRender(ui);
      expect(store.getSnapshot().view).toBe("home");
      ui.resize(80, 24);
      await settleRender(ui);
      expect(ui.captureCharFrame()).toContain("Needs attention");
      ui.resize(58, 18);
      await settleRender(ui);
      expect(ui.captureCharFrame()).toContain("Repositories");
      // Move through each item, including a card that starts below the fold.
      for (
        let index = 0;
        index < 25 && !ui.captureCharFrame().includes("Code Search · v e");
        index++
      ) {
        ui.mockInput.pressKey("TAB");
        await settleRender(ui);
      }
      expect(ui.captureCharFrame()).toContain("Code Search · v e");
    } finally {
      await ui.dispose();
    }
  } finally {
    store.dispose();
    if (previous === undefined) delete process.env.REPOTRUCK_CONFIG_DIR;
    else process.env.REPOTRUCK_CONFIG_DIR = previous;
    f.cleanup();
  }
});

test("launch targets use the appropriate system adapter and pass the exact repository path", async () => {
  const f = workspaceFixture();
  const candidates = new Set(["xdg-open", "ptyxis", "zeditor", "github", "gitkraken", "nvim"]);
  const whichImpl = async (cmd: string) => (candidates.has(cmd) ? cmd : null);
  try {
    const linux = {
      customApps: [],
      platform: "linux" as const,
      env: { WAYLAND_DISPLAY: "desktop" },
      whichImpl,
      interactive: false,
    };
    expect((await detectApps(linux)).map(({ name }) => name)).toEqual([
      "file-manager",
      "terminal",
      "zed",
      "neovim",
      "gitkraken",
    ]);
    const terminal = (await resolveApp("terminal", linux))!;
    expect(terminal.interaction).toBe("desktop");
    await runAppInRepo(
      { root: f.root, config: f.config, ref: "acme/api", app: terminal, mode: "foreground" },
      {
        spawnImpl: async (request) => {
          expect(request).toEqual({
            command: "ptyxis",
            cwd: f.repoDir,
            args: ["--new-window", "--working-directory", f.repoDir],
          });
          return 0;
        },
      },
    );
    const headless = {
      ...linux,
      env: { SHELL: "/bin/sh" },
      whichImpl: async (command: string) => (command === "/bin/sh" ? command : null),
    };
    expect(await resolveApp("terminal", headless)).toBeNull();
    expect(await resolveApp("terminal", { ...headless, interactive: true })).toMatchObject({
      command: "/bin/sh",
      interaction: "attached",
    });
    const win = {
      ...linux,
      platform: "win32" as const,
      env: {},
      whichImpl: async (command: string) => command,
    };
    expect((await resolveApp("terminal", win))?.args).toEqual([
      "--window",
      "new",
      "new-tab",
      "--startingDirectory",
      "{repoDir}",
    ]);
    expect((await resolveApp("file-manager", { ...win, platform: "darwin" }))?.command).toBe(
      "/usr/bin/open",
    );
  } finally {
    f.cleanup();
  }
});
