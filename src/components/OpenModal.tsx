import { useKeyboard, useTerminalDimensions } from "@opentui/react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { type AppEntry, LAUNCH_CATEGORIES } from "../services/launcher.ts";
import { ModalShell, SelectList } from "./ModalShell.tsx";
import type { Store, StoreSnapshot } from "./store.ts";
import { theme } from "./theme.ts";
import { clampBoxLine, visibleSlice } from "./windowing.ts";

export function OpenModal({
  store,
  onSuspendAndRun,
}: {
  store: Store;
  onSuspendAndRun: (run: () => Promise<number>) => Promise<void>;
}) {
  const snapshot: StoreSnapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { height, width } = useTerminalDimensions();
  const [cursor, setCursor] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [lookup, setLookup] = useState<{ command: string; app: AppEntry | null } | null>(null);
  const modal = snapshot.modal?.type === "open" ? snapshot.modal : null;
  const apps = modal?.apps ?? null;
  const location = modal?.location;
  const path = location && "path" in location ? location.path : null;
  const locationError = location && "error" in location ? location : null;
  const command = query.trim();
  const needle = command.toLowerCase();
  const matched = useMemo(
    () =>
      LAUNCH_CATEGORIES.flatMap((group) =>
        (apps ?? []).filter(
          (app) =>
            (app.category ?? "Custom") === group &&
            [app.name, app.label, app.command, group].some((value) =>
              value?.toLowerCase().includes(needle),
            ),
        ),
      ),
    [apps, needle],
  );
  const exactMatch = matched.some((app) =>
    [
      app.name,
      app.label,
      app.command,
      app.command
        .split(/[\\/]/)
        .at(-1)
        ?.replace(/\.(exe|cmd|bat)$/i, ""),
    ].some((value) => value?.toLowerCase() === needle),
  );
  const lookupCommand = apps !== null && path && needle && !exactMatch ? command : null;
  useEffect(() => {
    if (!lookupCommand) return;
    let current = true;
    void store.resolveOpenApp(lookupCommand).then(
      (app) => {
        if (current) setLookup({ command: lookupCommand, app });
      },
      () => {
        if (current) setLookup({ command: lookupCommand, app: null });
      },
    );
    return () => {
      current = false;
    };
  }, [lookupCommand, store]);
  const lookedUp = lookupCommand && lookup?.command === lookupCommand ? lookup : null;
  const additional = lookedUp?.app;
  const list =
    additional && !matched.some((app) => app.name === additional.name)
      ? [...matched, additional]
      : matched;
  const firstAvailable = Math.max(
    0,
    list.findIndex((app) => !app.unavailable),
  );
  const boundedCursor = Math.min(cursor ?? firstAvailable, Math.max(0, list.length - 1));
  const current = list[boundedCursor];
  const viewportRows = Math.max(1, height - (height < 22 ? 13 : 17));
  const window = visibleSlice(boundedCursor, list.length, viewportRows);
  const visibleApps = list.slice(window.start, window.end);
  const dimFg = theme.dim();
  const accentColor = theme.launcher();

  const ready = Boolean(path && modal && !modal.busy);
  const launchApp = (app: AppEntry) => {
    if (ready && !app.unavailable) void store.runOpenApp(app, onSuspendAndRun);
  };

  useKeyboard((key) => {
    if (modal && !modal.busy && locationError && key.name === "r") {
      key.stopPropagation();
      void store.openOpenModal(modal.key, modal.target);
      return;
    }
    if (locationError?.canSync && !modal?.busy && key.name === "s") {
      key.stopPropagation();
      void store.syncGistForOpen();
      return;
    }
    if (list.length === 0) return;
    if (!["up", "down", "pageup", "pagedown", "return"].includes(key.name)) return;
    key.stopPropagation();
    if (key.name === "up") {
      setCursor(Math.max(0, boundedCursor - 1));
    } else if (key.name === "down") {
      setCursor(Math.min(list.length - 1, boundedCursor + 1));
    } else if (key.name === "pageup") {
      setCursor(Math.max(0, boundedCursor - viewportRows));
    } else if (key.name === "pagedown") {
      setCursor(Math.min(list.length - 1, boundedCursor + viewportRows));
    } else if (key.name === "return" && current !== undefined) {
      launchApp(current);
    }
  });

  return (
    <ModalShell
      store={store}
      title="Open in app"
      hint="↑/↓ choose · PgUp/PgDn scroll · Enter open · Esc cancels"
      borderColor={accentColor}
      gap={0}
      onMouseScroll={(e) => {
        const isUp = e.scroll?.direction === "up" || e.button === 4;
        setCursor(
          Math.min(Math.max(0, list.length - 1), Math.max(0, boundedCursor + (isUp ? -1 : 1))),
        );
      }}
    >
      <text wrapMode="none" flexShrink={0}>
        {modal ? `${modal.target === "gist" ? "Gist" : "Repository"}: ${modal.key}` : ""}
      </text>
      {path && <text fg={dimFg}>{clampBoxLine(path, width - 6)}</text>}
      {locationError && (
        <text fg={theme.warning()} wrapMode="word">
          {locationError.error}
        </text>
      )}
      {path && (
        <input
          id="open-app-search"
          value={query}
          focused={ready}
          placeholder="Search apps or type a PATH command"
          onInput={(value) => {
            setQuery(value);
            setCursor(null);
            setLookup(null);
          }}
        />
      )}
      {apps === null ? <text fg={dimFg}>Checking checkout and detecting apps…</text> : null}
      {apps !== null && apps.length === 0 ? (
        <text fg={dimFg}>no apps detected (builtin, apps.json, or PATH)</text>
      ) : null}
      {apps !== null && list.length > 0 && (
        <text fg={dimFg}>{`${window.start + 1}–${window.end} of ${list.length} apps`}</text>
      )}
      {lookupCommand && !lookedUp && !matched.length && <text fg={dimFg}>Checking PATH…</text>}
      {lookedUp && !list.length && <text fg={dimFg}>No matching app or executable on PATH</text>}
      {current?.unavailable && (
        <text fg={theme.warning()} wrapMode="word">
          {current.unavailable}
        </text>
      )}
      <SelectList
        key={needle}
        items={visibleApps}
        cursor={boundedCursor - window.start}
        keyOf={(app) => app.name}
        labelOf={(app) =>
          `${app.category ?? "Custom"} · ${app.label ?? app.name}${app.unavailable ? " (unavailable)" : ""}`
        }
        fgOf={(app, selected) =>
          app.unavailable ? dimFg : selected ? theme.cursorFg() : theme.normal()
        }
        onSelect={(_app, index) => setCursor(window.start + index)}
        onActivate={launchApp}
      />
      <box
        flexDirection="row"
        flexWrap="wrap"
        gap={2}
        marginTop={height < 20 ? 0 : 1}
        flexShrink={0}
      >
        <text
          fg={ready && current && !current.unavailable ? theme.success() : dimFg}
          onMouseDown={(e) => {
            e.stopPropagation();
            if (current !== undefined) launchApp(current);
          }}
        >
          {"[ Open ]"}
        </text>
        {locationError?.canSync && (
          <text
            fg={modal?.busy ? dimFg : theme.accent()}
            onMouseDown={(event) => {
              event.stopPropagation();
              void store.syncGistForOpen();
            }}
          >
            {modal?.busy ? "Cloning…" : "[s] Clone Gist"}
          </text>
        )}
        {locationError && modal && (
          <text
            fg={theme.accent()}
            onMouseDown={(event) => {
              event.stopPropagation();
              if (!modal.busy) void store.openOpenModal(modal.key, modal.target);
            }}
          >
            [r] Check again
          </text>
        )}
        <text
          fg={dimFg}
          onMouseDown={(e) => {
            e.stopPropagation();
            store.closeModal();
          }}
        >
          {"[ Cancel ]"}
        </text>
      </box>
    </ModalShell>
  );
}
