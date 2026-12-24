import { expect, test } from "bun:test";
import { stripTerminalSequences, visibleWidth } from "@earendil-works/pi-tui";
import { TURN_DIVIDER_RENDERER_KEY, TURN_VIEW_KEY } from "./pi-hook-keys.ts";
import {
  createTurnView,
  installTurnHistory,
  renderTurnDivider,
  TURN_HISTORY_TOGGLE_SHORTCUT,
  TURN_REFRESH_WIDGET_KEY,
  type TurnHistoryApi,
  type TurnHistoryContext,
  turnView,
} from "./turn-history.ts";

const plainTheme = { fg: (_color: string, text: string): string => text };
const markedTheme = { fg: (color: string, text: string): string => `<${color}>${text}</${color}>` };

type RegisteredHandler =
  | ((event: unknown, ctx: TurnHistoryContext) => void)
  | (() => { readonly action: "continue" })
  | (() => void);

function required<T>(values: ReadonlyMap<string, T>, name: string): T {
  const value = values.get(name);
  if (value === undefined) throw new Error(`Missing ${name}`);
  return value;
}

function installed(mode: string) {
  const widgetKeys: string[] = [];
  const handlers = new Map<string, RegisteredHandler>();
  const shortcuts = new Map<string, (ctx: TurnHistoryContext) => void>();
  const ctx: TurnHistoryContext = {
    mode,
    ui: { theme: plainTheme, setWidget: (key) => void widgetKeys.push(key) },
  };
  const pi: TurnHistoryApi = {
    on: (event: "session_start" | "input" | "session_shutdown", handler: RegisteredHandler) => {
      handlers.set(event, handler);
    },
    registerShortcut: (key, options) => {
      shortcuts.set(key, options.handler);
    },
  };
  installTurnHistory(pi);
  const fire = (event: string) => required(handlers, event)({}, ctx);
  return { ctx, widgetKeys, shortcuts, fire };
}

function readFirstLine(lines: readonly string[]): string {
  const [line] = lines;
  if (line === undefined) throw new Error("Expected the divider to have a line.");
  return line;
}

test("a new view shows only the latest turn", () => {
  const store = createTurnView();
  expect(store.current()).toEqual({ hidden: true, turnsFromLatest: 0 });
  expect(Reflect.get(globalThis, TURN_VIEW_KEY)).toEqual({ hidden: true, turnsFromLatest: 0 });
});

test("focusing a turn hides the others and remembers which turn", () => {
  const store = createTurnView();
  store.toggleHidden();
  store.focus(3);
  expect(Reflect.get(globalThis, TURN_VIEW_KEY)).toEqual({ hidden: true, turnsFromLatest: 3 });
});

test("toggling keeps the focused turn and reset returns to the latest", () => {
  const store = createTurnView();
  store.focus(2);
  store.toggleHidden();
  expect(store.current()).toEqual({ hidden: false, turnsFromLatest: 2 });
  store.reset();
  expect(store.current()).toEqual({ hidden: true, turnsFromLatest: 0 });
});

test("starting a session hides history and publishes the divider drawing function", () => {
  const { fire } = installed("tui");
  turnView.focus(4);
  turnView.toggleHidden();
  fire("session_start");
  expect(turnView.current()).toEqual({ hidden: true, turnsFromLatest: 0 });
  const render = Reflect.get(globalThis, TURN_DIVIDER_RENDERER_KEY);
  expect(typeof render).toBe("function");
  expect(String(render({ direction: "later", hiddenCount: 2, width: 60 })[0])).toContain("2 later turns hidden");
  fire("session_shutdown");
  expect(Reflect.get(globalThis, TURN_DIVIDER_RENDERER_KEY)).toBeUndefined();
});

test("a session outside the terminal interface publishes nothing", () => {
  const { fire } = installed("rpc");
  fire("session_start");
  expect(Reflect.get(globalThis, TURN_DIVIDER_RENDERER_KEY)).toBeUndefined();
});

test("sending input returns the view to the latest turn", () => {
  const { fire } = installed("tui");
  turnView.focus(3);
  turnView.toggleHidden();
  expect(fire("input")).toEqual({ action: "continue" });
  expect(turnView.current()).toEqual({ hidden: true, turnsFromLatest: 0 });
});

test("the shortcut toggles the history and redraws the transcript", () => {
  const { ctx, shortcuts, widgetKeys } = installed("tui");
  turnView.reset();
  const toggle = required(shortcuts, TURN_HISTORY_TOGGLE_SHORTCUT);
  toggle(ctx);
  expect(turnView.current().hidden).toBe(false);
  toggle(ctx);
  expect(turnView.current().hidden).toBe(true);
  expect(widgetKeys).toEqual(Array(4).fill(TURN_REFRESH_WIDGET_KEY));
});

test("the earlier divider fills the width and leaves a blank line below", () => {
  const lines = renderTurnDivider(plainTheme, { direction: "earlier", hiddenCount: 3, width: 60 });
  expect(lines).toHaveLength(2);
  expect(visibleWidth(readFirstLine(lines))).toBe(60);
  expect(lines[0]).toContain("\u2191 3 earlier turns hidden \u00b7 Alt+H show");
  expect(lines[1]).toBe("");
});

test("the later divider is a single line pointing down", () => {
  const lines = renderTurnDivider(plainTheme, { direction: "later", hiddenCount: 1, width: 60 });
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("\u2193 1 later turn hidden \u00b7 Alt+H show");
});

test("the dashes, wording, and shortcut use different colors", () => {
  const line = readFirstLine(renderTurnDivider(markedTheme, { direction: "later", hiddenCount: 2, width: 60 }));
  expect(line).toContain("<muted>\u254c");
  expect(line).toContain("<accent>\u2193 2 later turns hidden</accent>");
  expect(line).toContain("<warning>Alt+H show</warning>");
});

test("a narrow transcript keeps only the summary within the width", () => {
  const line = readFirstLine(renderTurnDivider(plainTheme, { direction: "earlier", hiddenCount: 12, width: 14 }));
  expect(visibleWidth(stripTerminalSequences(line))).toBeLessThanOrEqual(14);
});
