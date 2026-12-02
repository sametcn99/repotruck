import path from "node:path";
import type { ScrollBoxRenderable } from "@opentui/core";
import { useKeyboard } from "@opentui/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Store } from "../store.ts";
import { theme } from "../theme.ts";
import { clampBoxLine } from "../windowing.ts";

type Action = { id: string; label: string; run: () => void };
type Card = { title: string; lines: string[]; actions: Action[]; attention?: boolean };

function count(value: number | "unavailable" | null): string {
  return value === null ? "checking…" : value === "unavailable" ? "unavailable" : String(value);
}

export function HomeView({ store, width }: { store: Store; width: number }) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const scroll = useRef<ScrollBoxRenderable | null>(null);
  const { root, phase, offline, dashboard, dashboardInventory, lastSync, projectStar } = snapshot;
  const setup = dashboardInventory !== null;
  const online = phase === "ready" && !offline;
  const active =
    !snapshot.navFocused && !snapshot.modal && !snapshot.dialog && !snapshot.contextMenu;
  const compact = width < 72;

  // biome-ignore lint/correctness/useExhaustiveDependencies: sync completion invalidates the workspace overview even when its Gist count is unchanged.
  useEffect(() => {
    if (dashboardInventory !== null) void store.refreshDashboardLocal();
  }, [store, dashboardInventory, lastSync]);

  useEffect(() => {
    if (phase === "ready" && dashboardInventory !== null && snapshot.userLogin !== null) {
      void store.refreshDashboardAccount();
      if (store.getSnapshot().projectStar.status === "idle") void store.refreshProjectStar();
    }
  }, [store, phase, snapshot.userLogin, dashboardInventory]);

  const values = [...snapshot.localHealth.values()];
  const missing = values.filter((repo) => repo.missing).length;
  const conflict = values.filter((repo) => repo.conflict).length;
  const dirty = values.filter((repo) => repo.dirty).length;
  const ahead = values.filter((repo) => repo.ahead > 0).length;
  const behind = values.filter((repo) => repo.behind > 0).length;
  const unchecked = values.filter((repo) => !repo.missing && !repo.gitChecked).length;
  const pendingGit = !setup || snapshot.gitHealthLoading;
  const gitCount = (quantity: number) =>
    pendingGit ? "checking…" : unchecked && !quantity ? "unknown" : String(quantity);
  const go = (view: Parameters<Store["setView"]>[0]) => () => store.setView(view);
  const link = (id: string, label: string, run: () => void): Action => ({ id, label, run });
  const scan = () => {
    store.setView("scan");
    if (!store.getSnapshot().scanPage) void store.scanAndAdopt(false);
  };
  const backups = dashboard.backups;
  const attention: Action[] = [];
  if (phase === "ready") {
    if (dashboard.reorganize === true)
      attention.push(
        link("layout", "Unfinished layout change · View health", () => {
          store.openDashboardRepos();
          store.setFocus("status");
          store.setRightPaneTab("health");
        }),
      );
    if (conflict)
      attention.push(
        link(
          "conflicts",
          `${conflict} active Git ${conflict === 1 ? "operation" : "operations"} · Review`,
          go("resolve"),
        ),
      );
    if (missing)
      attention.push(
        link(
          "missing",
          `${missing} missing ${missing === 1 ? "checkout" : "checkouts"} · Review`,
          () => store.openDashboardRepos("missing"),
        ),
      );
    if (typeof dashboard.localRepos === "number" && dashboard.localRepos > 0)
      attention.push(
        link(
          "untracked-repos",
          `${dashboard.localRepos} untracked ${dashboard.localRepos === 1 ? "repository" : "repositories"} · Scan`,
          scan,
        ),
      );
    if (dirty)
      attention.push(
        link("dirty", `${dirty} with local changes · Review`, () =>
          store.openDashboardRepos("dirty"),
        ),
      );
    if (ahead)
      attention.push(
        link("ahead", `${ahead} ahead of upstream · Review`, () =>
          store.openDashboardRepos("ahead"),
        ),
      );
    if (behind)
      attention.push(
        link("behind", `${behind} behind upstream · Review`, () =>
          store.openDashboardRepos("behind"),
        ),
      );
    if (backups && typeof backups === "object" && backups.total === 0 && values.length)
      attention.push(link("backup", "No inventory backup · Open Trash & Backups", go("trash")));
  }
  const gists = dashboard.localGists;
  const gistCount = (field: "local" | "missing" | "untracked" | "invalid") =>
    count(gists && typeof gists === "object" ? gists[field] : gists);
  const checksPending =
    pendingGit || [dashboard.localRepos, dashboard.reorganize, dashboard.backups].includes(null);
  const checksFailed =
    [dashboard.localRepos, dashboard.reorganize, dashboard.backups].includes("unavailable") ||
    unchecked > 0;
  const cards: Card[] = [
    {
      title: "Repositories",
      lines: [
        setup
          ? `${values.length} tracked  ·  ${values.length - missing} on disk  ·  ${missing} missing`
          : "Loading local inventory…",
        `Local untracked  ${count(dashboard.localRepos)}`,
      ],
      actions:
        phase === "ready"
          ? [
              link("repositories", "Browse repositories · v k", () =>
                store.openDashboardRepos("tracked"),
              ),
            ]
          : [],
    },
    {
      title: "Needs attention",
      attention: true,
      lines: attention.length
        ? []
        : [
            checksPending
              ? "Checking workspace…"
              : checksFailed
                ? "Some checks are unavailable"
                : "No issues found",
          ],
      actions: attention,
    },
    {
      title: "Local Git",
      lines: [
        `${gitCount(dirty)} changed  ·  ${gitCount(ahead)} ahead  ·  ${gitCount(behind)} behind`,
        ...(!pendingGit && unchecked ? [`${unchecked} checkouts could not be checked`] : []),
      ],
      actions: phase === "ready" ? [link("status", "Open Git status · v t", go("status"))] : [],
    },
    {
      title: "Gists",
      lines: [
        `${count(dashboardInventory)} tracked  ·  ${gistCount("local")} local  ·  ${gistCount("missing")} missing`,
        `Local untracked  ${gistCount("untracked")}`,
        `Account untracked  ${online ? count(dashboard.accountGists) : phase === "loading" ? "connecting…" : "unavailable"}`,
        ...(gists && typeof gists === "object" && gists.invalid
          ? [`${gists.invalid} invalid or conflicting checkouts`]
          : []),
      ],
      actions:
        phase === "ready"
          ? [
              link("gists", "Open Gists · v j", () => store.openDashboardGists("all")),
              ...(gists && typeof gists === "object" && gists.untracked > 0
                ? [
                    link("gist-local", "Review local untracked", () =>
                      store.openDashboardGists("local-untracked"),
                    ),
                  ]
                : []),
              ...(online && typeof dashboard.accountGists === "number" && dashboard.accountGists > 0
                ? [
                    link("gist-account", "Review account untracked", () =>
                      store.openDashboardGists("account-untracked"),
                    ),
                  ]
                : []),
            ]
          : [],
    },
  ];
  const pinned = [...snapshot.localHealth].filter(([, health]) => health.pinned);
  const profileCount = Object.keys(snapshot.profiles).length;
  const pinnedLinks = pinned.slice(0, 3).map(([key, health]) => {
    const hint = health.missing
      ? " · missing"
      : health.conflict
        ? " · Git operation"
        : health.dirty
          ? " · changed"
          : "";
    return link(`pinned-${key}`, key + hint, () => store.openDetailModal(key));
  });
  if (pinned.length > 3)
    pinnedLinks.push(
      link("all-pinned", `View all ${pinned.length} pinned repositories`, () =>
        store.openDashboardRepos("pinned"),
      ),
    );
  const workspaceCards: Card[] = [
    {
      title: "Pinned repositories",
      lines:
        pinned.length === 0
          ? [setup ? "Pin frequently used repos with Shift+P in the Cockpit." : "Loading pins…"]
          : phase === "ready"
            ? []
            : [`${pinned.length} pinned`],
      actions: phase === "ready" ? pinnedLinks : [],
    },
    {
      title: "Workspace tools",
      lines: [
        `${snapshot.workspacePreset} layout · ${profileCount} ${profileCount === 1 ? "profile" : "profiles"}`,
        backups && typeof backups === "object"
          ? backups.total === 0
            ? "No inventory snapshots yet"
            : `${backups.total} inventory ${backups.total === 1 ? "snapshot" : "snapshots"}`
          : `Inventory snapshots  ${count(backups)}`,
        ...(backups && typeof backups === "object" && backups.latest
          ? [`Latest snapshot  ${backups.latest.slice(0, 16).replace("T", " ")} UTC`]
          : []),
      ],
      actions:
        phase === "ready"
          ? [
              link("workspace-backups", "Trash & Backups · v b", go("trash")),
              link("workspace-profiles", "Profiles · v f", go("profiles")),
              link("workspace-switch", "Switch workspace", () => void store.openWorkspacePicker()),
            ]
          : [],
    },
  ];
  const activity = snapshot.statuses.slice(-3).reverse();
  const quick: Action[] =
    phase === "ready"
      ? [
          ...(online ? [link("sync", "Sync · v s", go("sync"))] : []),
          link("scan", "Scan · v n", scan),
          ...(online && values.length === 0
            ? [link("clone", "Clone a repository", store.openCloneModal)]
            : []),
          link("search", "Code Search · v e", go("search")),
          link("run", "Run Console · v r", go("run")),
          link("presets", "Presets · v p", go("presets")),
          ...(offline ? [link("connect", "Sign in · Settings", go("settings"))] : []),
        ]
      : phase === "error"
        ? [
            link("offline", "Continue offline", () => void store.enterOfflineMode()),
            link("connect", "Sign in to GitHub", () => void store.startDeviceFlow()),
            link("retry", "Retry connection", () => void store.init()),
          ]
        : setup
          ? [link("offline", "Continue offline", () => void store.enterOfflineMode())]
          : [];
  const star =
    projectStar.status === "available"
      ? link("give-star", "★ Give star [s]", () => void store.giveProjectStar())
      : projectStar.status === "error"
        ? link("retry-star", "Retry GitHub check", () => void store.refreshProjectStar())
        : null;
  const starStatus =
    projectStar.status === "submitting"
      ? "Giving star and verifying…"
      : projectStar.status === "checking"
        ? "Checking star status…"
        : projectStar.status === "starred"
          ? "★ Starred on GitHub"
          : null;
  const regularActions = [
    ...cards.flatMap((card) => card.actions),
    ...quick,
    ...workspaceCards.flatMap((card) => card.actions),
  ];
  const actions = star ? [star, ...regularActions] : regularActions;
  const focused = actions.find(({ id }) => id === focusedId) ?? regularActions[0] ?? star;
  const position = actions.findIndex(({ id }) => id === focused?.id);
  const move = (delta: number) => {
    if (!actions.length) return;
    const next =
      position < 0
        ? delta > 0
          ? 0
          : actions.length - 1
        : (position + delta + actions.length) % actions.length;
    setFocusedId(actions[next]!.id);
    scroll.current?.scrollChildIntoView(actions[next]!.id);
  };
  useKeyboard((key) => {
    const current = store.getSnapshot();
    if (
      !active ||
      current.view !== "home" ||
      current.modal ||
      current.navFocused ||
      key.ctrl ||
      key.meta
    )
      return;
    if (key.name === "tab" || key.name === "up" || key.name === "down") {
      key.stopPropagation();
      move(key.shift || key.name === "up" ? -1 : 1);
    } else if (key.name === "return" && focused) {
      key.stopPropagation();
      focused.run();
    } else if (key.name === "s" && !key.shift && star?.id === "give-star") {
      key.stopPropagation();
      star.run();
    } else if (key.name === "r" && phase === "ready") {
      key.stopPropagation();
      store.refreshDashboard();
    }
  });
  const action = (item: Action, featured = false) => (
    <text
      key={item.id}
      id={item.id}
      wrapMode="word"
      flexShrink={0}
      fg={
        active && focused?.id === item.id
          ? theme.cursorFg()
          : featured
            ? theme.background()
            : theme.accent()
      }
      bg={
        active && focused?.id === item.id
          ? theme.cursorBg()
          : featured
            ? theme.warning()
            : undefined
      }
      onMouseDown={(event) => {
        if (event.button !== 0 || !active) return;
        event.stopPropagation();
        setFocusedId(item.id);
        item.run();
      }}
    >
      {featured ? ` ${item.label} ` : `› ${item.label}`}
    </text>
  );
  const card = ({ title, lines, actions: links, attention }: Card) => (
    <box
      key={title}
      border
      borderColor={attention && links.length ? theme.warning() : theme.border()}
      flexBasis={compact ? "auto" : 0}
      flexGrow={compact ? 0 : 1}
      flexShrink={0}
      flexDirection="column"
      paddingLeft={1}
      paddingRight={1}
      minWidth={0}
    >
      <text fg={attention && links.length ? theme.warning() : theme.accent()} flexShrink={0}>
        {title}
      </text>
      {lines.map((line) => (
        <text key={line} fg={theme.normal()} wrapMode="word" flexShrink={0}>
          {line}
        </text>
      ))}
      {links.map((item) => action(item))}
    </box>
  );

  const row = (items: Card[]) => (
    <box
      key={items[0]?.title}
      flexDirection={compact ? "column" : "row"}
      gap={compact ? 0 : 1}
      flexShrink={0}
    >
      {items.map(card)}
    </box>
  );

  return (
    <scrollbox
      ref={scroll}
      flexGrow={1}
      width="100%"
      focused={false}
      contentOptions={{ padding: 1, flexDirection: "column", gap: compact ? 0 : 1 }}
    >
      <box
        flexDirection={compact ? "column" : "row"}
        justifyContent="space-between"
        gap={1}
        flexShrink={0}
      >
        <box flexDirection="column" flexGrow={1} minWidth={0}>
          <text fg={theme.accent()}>{`Dashboard · ${path.basename(root) || root}`}</text>
          <text fg={theme.dim()} wrapMode="none">
            {clampBoxLine(root, width - (compact || (!star && !starStatus) ? 6 : 40))}
          </text>
          <text fg={offline || phase === "error" ? theme.warning() : theme.dim()} wrapMode="word">
            {`${online ? "Connected" : offline ? "Offline" : phase === "error" ? "Connection unavailable" : "Connecting…"}  ·  Last sync ${lastSync?.slice(0, 16).replace("T", " ") ?? (setup ? "never" : "…")}`}
          </text>
          {phase === "error" && snapshot.errorMessage && (
            <text fg={theme.warning()} wrapMode="word">
              {snapshot.errorMessage}
            </text>
          )}
        </box>
        {(star || starStatus) && (
          <box
            border
            borderColor={
              active && star && focused?.id === star.id
                ? theme.focusBorder()
                : projectStar.status === "starred"
                  ? theme.success()
                  : star
                    ? theme.warning()
                    : theme.border()
            }
            alignSelf="flex-start"
            flexDirection="column"
            flexShrink={0}
            paddingLeft={1}
            paddingRight={1}
          >
            <text fg={theme.normal()} flexShrink={0}>
              Repotruck on GitHub
            </text>
            {star ? (
              action(star, true)
            ) : (
              <text
                fg={projectStar.status === "starred" ? theme.success() : theme.dim()}
                flexShrink={0}
              >
                {starStatus}
              </text>
            )}
          </box>
        )}
      </box>
      {phase === "error" && (
        <box flexDirection="row" flexWrap="wrap" gap={2} flexShrink={0}>
          {quick.map((item) => action(item))}
        </box>
      )}
      {row(cards.slice(0, 2))}
      {row(cards.slice(2))}
      {phase !== "error" && quick.length > 0 && (
        <box flexDirection="column" flexShrink={0}>
          <text fg={theme.dim()}>
            {values.length === 0 && phase === "ready" ? "Start here" : "Quick actions"}
          </text>
          <box flexDirection="row" flexWrap="wrap" gap={2}>
            {quick.map((item) => action(item))}
          </box>
        </box>
      )}
      {row(workspaceCards)}
      {phase === "ready" && (
        <box
          flexDirection="column"
          border
          borderColor={theme.border()}
          flexShrink={0}
          paddingLeft={1}
          paddingRight={1}
        >
          <text fg={theme.accent()}>Recent activity</text>
          {activity.length === 0 ? (
            <text fg={theme.dim()}>No activity in this session yet.</text>
          ) : (
            activity.map((entry) => (
              <text
                key={entry.id}
                fg={theme.phaseColor(entry.phase)}
                wrapMode="word"
                flexShrink={0}
              >
                {`${entry.phase === "DONE" ? "✓" : entry.phase === "FAILED" ? "!" : "›"} ${entry.key}${entry.message ? ` · ${entry.message}` : ""}`}
              </text>
            ))
          )}
        </box>
      )}
    </scrollbox>
  );
}
