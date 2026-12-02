import { useKeyboard, useTerminalDimensions } from "@opentui/react";
import { useState, useSyncExternalStore } from "react";
import type { AppEntry, LaunchCategory } from "../services/launcher.ts";
import { ModalShell, SelectList } from "./ModalShell.tsx";
import type { Store, StoreSnapshot } from "./store.ts";
import { theme } from "./theme.ts";
import { visibleSlice } from "./windowing.ts";

export function OpenModal({
  store,
  onSuspendAndRun,
}: {
  store: Store;
  onSuspendAndRun: (run: () => Promise<number>) => Promise<void>;
}) {
  const snapshot: StoreSnapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { height } = useTerminalDimensions();
  const [cursor, setCursor] = useState(0);
  const modal = snapshot.modal;
  const apps = modal !== null && modal.type === "open" ? modal.apps : null;
  const groups: readonly LaunchCategory[] = [
    "System",
    "Editors & IDEs",
    "Agents",
    "Git clients",
    "Custom",
  ];
  const list = groups.flatMap((group) =>
    (apps ?? []).filter((app) => (app.category ?? "Custom") === group),
  );
  const boundedCursor = Math.min(cursor, Math.max(0, list.length - 1));
  const current = list[boundedCursor];
  const viewportRows = Math.max(2, height - 15);
  const window = visibleSlice(boundedCursor, list.length, viewportRows);
  const visibleApps = list.slice(window.start, window.end);
  const dimFg = theme.dim();
  const accentColor = theme.launcher();

  const launchApp = (app: AppEntry) => {
    if (app.interaction === "desktop") void store.runOpenApp(app.name, true);
    else void onSuspendAndRun(() => store.runOpenApp(app.name));
  };

  useKeyboard((key) => {
    if (list.length === 0) return;
    if (key.name === "up") {
      setCursor(Math.max(0, boundedCursor - 1));
    } else if (key.name === "down") {
      setCursor(Math.min(list.length - 1, boundedCursor + 1));
    } else if (key.name === "return" && current !== undefined) {
      launchApp(current);
    }
  });

  return (
    <ModalShell
      store={store}
      title="Open in app"
      hint="Up/Down choose · Enter open · Escape cancels"
      borderColor={accentColor}
      gap={0}
      onMouseScroll={(e) => {
        const isUp = e.scroll?.direction === "up" || e.button === 4;
        setCursor((c) => Math.min(Math.max(0, list.length - 1), Math.max(0, c + (isUp ? -1 : 1))));
      }}
    >
      <text
        wrapMode="none"
        flexShrink={0}
      >{`Repository: ${modal !== null && modal.type === "open" ? modal.key : ""}`}</text>
      {apps === null ? <text fg={dimFg}>detecting apps…</text> : null}
      {apps !== null && apps.length === 0 ? (
        <text fg={dimFg}>no apps detected (builtin, apps.json, or PATH)</text>
      ) : null}
      <SelectList
        items={visibleApps}
        cursor={boundedCursor - window.start}
        keyOf={(app) => app.name}
        labelOf={(app) => `${app.category ?? "Custom"} · ${app.label ?? app.name}`}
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
          fg={current !== undefined ? theme.success() : dimFg}
          onMouseDown={(e) => {
            e.stopPropagation();
            if (current !== undefined) launchApp(current);
          }}
        >
          {"[ Open ]"}
        </text>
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
