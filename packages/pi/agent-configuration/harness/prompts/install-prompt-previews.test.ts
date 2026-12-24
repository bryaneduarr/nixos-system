import { expect, test } from "bun:test";
import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import type { SplitViewTheme } from "../split-view/split-view-frame.ts";
import { TURN_MENU_SHORTCUT, TURN_REFRESH_WIDGET_KEY, turnView } from "../transcript/turn-history.ts";
import { ENTRY_TIMESTAMP, requireElement } from "./browser/prompt-browser.test-double.ts";
import type { PromptPanel } from "./browser/prompt-browser.ts";
import { installPromptPreviews, type PromptContext, type PromptExtensionApi } from "./install-prompt-previews.ts";
import type { PromptBrowserFactory, PromptOverlayOptions } from "./view-prompt.ts";

const plainTheme: SplitViewTheme = {
  fg: (_color, text) => text,
  bg: (_color, text) => text,
  bold: (text) => text,
};

test("the turn menu focuses the chosen turn and redraws the transcript", async () => {
  const handlers = new Map<string, (ctx: PromptContext) => Promise<void>>();
  const panels: PromptPanel[] = [];
  const widgetKeys: string[] = [];
  const userEntry = (id: string): SessionEntry => ({
    type: "message",
    id,
    parentId: null,
    timestamp: ENTRY_TIMESTAMP,
    message: { role: "user", content: id, timestamp: 1 },
  });
  const ctx: PromptContext = {
    mode: "tui",
    sessionManager: { getBranch: () => [userEntry("first"), userEntry("second"), userEntry("third")] },
    ui: {
      notify: () => {},
      getEditorText: () => "",
      setWidget: (key) => void widgetKeys.push(key),
      custom: <T>(factory: PromptBrowserFactory<T>) =>
        new Promise<T>((resolve) => {
          panels.push(factory({ terminal: { rows: 100 }, requestRender: () => {} }, plainTheme, {}, resolve));
        }),
    },
  };
  const pi: PromptExtensionApi = {
    registerShortcut: (key, options) => void handlers.set(key, options.handler),
    registerCommand: () => {},
  };
  installPromptPreviews(pi);
  turnView.reset();

  const openTurnMenu = handlers.get(TURN_MENU_SHORTCUT);
  if (openTurnMenu === undefined) throw new Error("turn menu not registered");
  const opening = openTurnMenu(ctx);
  const panel = requireElement(panels, 0, "turn menu did not open");
  panel.handleInput("\t");
  panel.handleInput("j");
  panel.handleInput("j");
  panel.handleInput("\r");
  await opening;

  expect(turnView.current()).toEqual({ hidden: true, turnsFromLatest: 2 });
  expect(widgetKeys).toEqual([TURN_REFRESH_WIDGET_KEY, TURN_REFRESH_WIDGET_KEY]);
});

test("installation opens the prompt viewer and browser with original branch text", async () => {
  const shortcuts: ((ctx: PromptContext) => Promise<void>)[] = [];
  const commands: ((args: string, ctx: PromptContext) => Promise<void>)[] = [];
  const panels: PromptPanel[] = [];
  const overlays: PromptOverlayOptions[] = [];
  const latest = "original\n".repeat(30);
  const notifications: string[] = [];
  let mode = "tui";
  let entries: SessionEntry[] = [
    {
      type: "message",
      id: "1",
      parentId: null,
      timestamp: ENTRY_TIMESTAMP,
      message: { role: "user", content: "earlier", timestamp: 1 },
    },
    {
      type: "message",
      id: "2",
      parentId: "1",
      timestamp: ENTRY_TIMESTAMP,
      message: {
        role: "user",
        content: [
          { type: "text", text: latest },
          { type: "image", data: "", mimeType: "image/png" },
        ],
        timestamp: 2,
      },
    },
  ];
  const ctx: PromptContext = {
    get mode() {
      return mode;
    },
    sessionManager: { getBranch: () => entries },
    ui: {
      notify: (message) => {
        notifications.push(message);
      },
      getEditorText: () => "",
      setWidget: () => {},
      custom: <T>(factory: PromptBrowserFactory<T>, options: PromptOverlayOptions) => {
        overlays.push(options);
        return new Promise<T>((resolve) => {
          panels.push(factory({ terminal: { rows: 100 }, requestRender: () => {} }, plainTheme, {}, resolve));
        });
      },
    },
  };
  const pi: PromptExtensionApi = {
    registerShortcut: (key, options) => {
      if (key === "ctrl+alt+u") shortcuts.push(options.handler);
    },
    registerCommand: (name, options) => {
      expect(name).toBe("prompts");
      commands.push(options.handler);
    },
  };
  installPromptPreviews(pi);
  const shortcut = requireElement(shortcuts, 0, "shortcut not registered");
  const command = requireElement(commands, 0, "command not registered");

  const viewing = shortcut(ctx);
  expect(overlays).toHaveLength(1);
  await shortcut(ctx);
  expect(overlays).toHaveLength(1);
  const openedPanel = requireElement(panels, 0, "viewer did not open");
  expect(openedPanel.render(80).join("\n")).toContain("original");
  openedPanel.handleInput("G");
  expect(openedPanel.render(80).join("\n")).toContain("original");
  openedPanel.handleInput("\x1b");
  await viewing;
  const choosing = command("", ctx);
  await Promise.resolve();
  const chosenPanel = requireElement(panels, 1, "command did not open the browser");
  chosenPanel.handleInput("\t");
  chosenPanel.handleInput("j");
  expect(chosenPanel.render(80).join("\n")).toContain("earlier");
  chosenPanel.handleInput("\x1b");
  await choosing;
  entries = [];
  await shortcut(ctx);
  expect(notifications).toEqual(["No prompts, draft, or agent outputs in this branch."]);
  mode = "rpc";
  await shortcut(ctx);
  expect(notifications).toHaveLength(1);
});
