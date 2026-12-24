import { type Component, type TUI, TuiAltScreen, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { type SplitViewTheme, THEME_ACCENT, THEME_MUTED, THEME_WARNING } from "../split-view/split-view-frame.ts";
import { TUI_MODE } from "../split-view/terminal-keys.ts";
import { DOT_SEPARATOR } from "../values/text-lines.ts";
import { TURN_DIVIDER_RENDERER_KEY, TURN_VIEW_KEY } from "./pi-hook-keys.ts";

const LATEST_TURN_ONLY: TurnView = { hidden: true, turnsFromLatest: 0 };
const DASHES_PER_SIDE_MINIMUM = 2;
const TURN_DIVIDER_DASH = "\u254c";
const TURN_DIVIDER_ARROW = { earlier: "\u2191", later: "\u2193" } as const;
const TURN_DIVIDER_DIRECTION_WORD = { earlier: "earlier", later: "later" } as const;
const TURN_DIVIDER_ACTION = "show";
export const TURN_HISTORY_TOGGLE_SHORTCUT = "alt+h";
export const TURN_MENU_SHORTCUT = "alt+t";
const TURN_HISTORY_TOGGLE_LABEL = "Alt+H";
const TURN_HISTORY_TOGGLE_DESCRIPTION = "Show or hide the turns outside the focused one";
export const TURN_MENU_DESCRIPTION = "Choose which prompt and output turn the transcript shows";
export const TURN_REFRESH_WIDGET_KEY = "harness-turn-refresh";

type TranscriptRefreshPosition = "keep-position" | "turn-start";

export interface TranscriptRefreshUi {
  setWidget(key: string, content: ((tui: TUI) => Component) | undefined): void;
}

type TurnDividerDirection = "earlier" | "later";

interface TurnDividerRequest {
  readonly direction: TurnDividerDirection;
  readonly hiddenCount: number;
  readonly width: number;
}

export interface TurnHistoryContext {
  readonly mode: string;
  readonly ui: TranscriptRefreshUi & {
    readonly theme: Pick<SplitViewTheme, "fg">;
  };
}

export interface TurnHistoryApi {
  on(event: "session_start", handler: (event: unknown, ctx: TurnHistoryContext) => void): void;
  on(event: "input", handler: () => { readonly action: "continue" }): void;
  on(event: "session_shutdown", handler: () => void): void;
  registerShortcut(
    key: string,
    options: { readonly description: string; readonly handler: (ctx: TurnHistoryContext) => void },
  ): void;
}

interface TurnView {
  readonly hidden: boolean;
  readonly turnsFromLatest: number;
}

interface TurnViewStore {
  reset(): void;
  toggleHidden(): void;
  focus(turnsFromLatest: number): void;
  current(): TurnView;
}

export function createTurnView(): TurnViewStore {
  let view = LATEST_TURN_ONLY;
  const update = (next: TurnView): void => {
    view = next;
    Reflect.set(globalThis, TURN_VIEW_KEY, view);
  };

  update(view);

  return {
    reset() {
      update(LATEST_TURN_ONLY);
    },
    toggleHidden() {
      update({ ...view, hidden: !view.hidden });
    },
    focus(turnsFromLatest) {
      update({ hidden: true, turnsFromLatest });
    },
    current() {
      return view;
    },
  };
}

export function renderTurnDivider(theme: Pick<SplitViewTheme, "fg">, request: TurnDividerRequest): string[] {
  const { direction, hiddenCount, width } = request;
  const noun = hiddenCount === 1 ? "turn" : "turns";
  const summary = `${TURN_DIVIDER_ARROW[direction]} ${hiddenCount} ${TURN_DIVIDER_DIRECTION_WORD[direction]} ${noun} hidden`;
  const action = `${TURN_HISTORY_TOGGLE_LABEL} ${TURN_DIVIDER_ACTION}`;
  const labelWidth = visibleWidth(`${summary}${DOT_SEPARATOR}${action}`) + 2;
  const dashCount = width - labelWidth;
  if (dashCount < DASHES_PER_SIDE_MINIMUM * 2) {
    return [theme.fg(THEME_ACCENT, truncateToWidth(summary, Math.max(1, width), "", true))];
  }
  const left = Math.floor(dashCount / 2);
  const dashes = (count: number): string => theme.fg(THEME_MUTED, TURN_DIVIDER_DASH.repeat(count));
  const label = [
    theme.fg(THEME_ACCENT, summary),
    theme.fg(THEME_MUTED, DOT_SEPARATOR),
    theme.fg(THEME_WARNING, action),
  ].join("");
  const line = `${dashes(left)} ${label} ${dashes(dashCount - left)}`;
  return direction === "earlier" ? [line, ""] : [line];
}

export function refreshTranscript(ui: TranscriptRefreshUi, position: TranscriptRefreshPosition): void {
  ui.setWidget(TURN_REFRESH_WIDGET_KEY, (tui) => {
    if (position === "turn-start" && tui instanceof TuiAltScreen) tui.scrollToTop();
    return { render: () => [], invalidate: () => {} };
  });
  ui.setWidget(TURN_REFRESH_WIDGET_KEY, undefined);
}

export function installTurnHistory(pi: TurnHistoryApi): void {
  pi.on("session_start", (_event, ctx) => {
    if (ctx.mode !== TUI_MODE) return;
    turnView.reset();
    Reflect.set(globalThis, TURN_DIVIDER_RENDERER_KEY, (request: TurnDividerRequest) =>
      renderTurnDivider(ctx.ui.theme, request),
    );
  });

  pi.on("input", () => {
    turnView.reset();
    return { action: "continue" };
  });

  pi.on("session_shutdown", () => {
    Reflect.deleteProperty(globalThis, TURN_DIVIDER_RENDERER_KEY);
  });

  pi.registerShortcut(TURN_HISTORY_TOGGLE_SHORTCUT, {
    description: TURN_HISTORY_TOGGLE_DESCRIPTION,
    handler: (ctx) => {
      turnView.toggleHidden();
      refreshTranscript(ctx.ui, turnView.current().hidden ? "turn-start" : "keep-position");
    },
  });
}

export const turnView: TurnViewStore = createTurnView();
