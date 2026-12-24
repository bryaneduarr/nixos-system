import { expect, test } from "bun:test";
import { Markdown, type MarkdownTheme, visibleWidth } from "@earendil-works/pi-tui";
import type { SplitViewTheme } from "../split-view/split-view-frame.ts";
import { requireElement } from "./browser/prompt-browser.test-double.ts";
import type { PromptPanel } from "./browser/prompt-browser.ts";
import type { ClipboardWriter } from "./browser/prompt-keys.ts";
import {
  type PromptBrowserFactory,
  type PromptOverlayOptions,
  type PromptViewerUi,
  previewPrompt,
  viewPrompt,
} from "./view-prompt.ts";

const identity = (text: string) => text;

const markdownTheme: MarkdownTheme = {
  heading: identity,
  link: identity,
  linkUrl: identity,
  code: identity,
  codeBlock: identity,
  codeBlockBorder: identity,
  quote: identity,
  quoteBorder: identity,
  hr: identity,
  listBullet: identity,
  bold: identity,
  italic: identity,
  strikethrough: identity,
  underline: identity,
};

const plainTheme: SplitViewTheme = {
  fg: (_color, text) => text,
  bg: (_color, text) => text,
  bold: (text) => text,
};

const unusedClipboard: ClipboardWriter = () => {};

function renderPreview(text: string, width: number): string[] {
  const component = new Markdown(text, 1, 0, markdownTheme, undefined, {
    preserveOrderedListMarkers: true,
    preserveBackslashEscapes: true,
    transform: (markdown, availableWidth) => previewPrompt(markdown, availableWidth),
  });
  return component.render(width).map((line) => line.trimEnd());
}

test("short prompts are left unchanged", () => {
  expect(previewPrompt("**Hello**", 80)).toBe("**Hello**");
  expect(previewPrompt("first\nsecond\nthird", 80)).toBe("first\nsecond\nthird");
});

test("long prompts show three plain lines ending in dots", () => {
  const text = "first\nsecond\nthird\nfourth";
  expect(previewPrompt(text, 80)).toBe("first\nsecond\nthird...");
  expect(renderPreview(text, 80).filter((line) => line.trim() !== "")).toEqual([" first", " second", " third..."]);
  expect(previewPrompt("word ".repeat(10000), 80).length).toBeLessThan(400);
});

test("punctuation in a truncated prompt is shown without backslashes", () => {
  const text =
    "This is a test prompt on what I\n\nWant to do...\n\nCtrl+Alt+U: For full prompt. | Use /prompts\nfourth";
  const rendered = renderPreview(text, 80).join("\n");
  expect(rendered).toContain("Want to do");
  expect(rendered).not.toContain("\\");
});

test("code and Markdown syntax in a truncated prompt stays plain text", () => {
  const lines = renderPreview("```\n# not a heading\n- not a list\n```\nlast hidden line", 80);
  expect(lines.join("\n")).toContain("```");
  expect(lines.join("\n")).toContain("# not a heading");
  expect(lines.join("\n")).toContain("- not a list...");
  expect(lines.join("\n")).not.toContain("\\");
  expect(lines.join("\n")).not.toContain("last hidden line");
});

test("previews stay within the width for wide characters and narrow terminals", () => {
  for (const width of [10, 20, 40, 80]) {
    const lines = renderPreview(`${"\u754c\u{1f642} word ".repeat(1000)}\nlast hidden line`, width);
    expect(lines.join("\n")).toContain("...");
    expect(lines.join("\n")).not.toContain("last hidden line");
    expect(lines.length).toBeLessThan(25);
    for (const line of lines) expect(visibleWidth(line)).toBeLessThanOrEqual(width);
  }
});

test("viewer scrolls the complete prompt, resizes, and closes without editing", async () => {
  const panels: PromptPanel[] = [];
  let renders = 0;
  const terminal = { rows: 24 };
  const text = Array.from({ length: 20 }, (_, index) => `line ${index}`).join("\n");
  const ui: PromptViewerUi = {
    custom: <T>(factory: PromptBrowserFactory<T>) =>
      new Promise<T>((resolve) => {
        panels.push(factory({ terminal, requestRender: () => renders++ }, plainTheme, {}, resolve));
      }),
  };
  const viewing = viewPrompt({
    ui,
    collections: { prompts: [{ text, label: "Latest", turn: { kind: "turn", turnsFromLatest: 0 } }], outputs: [] },
    clipboard: unusedClipboard,
    selection: { kind: "read-only" },
  });
  const panel = requireElement(panels, 0, "viewer did not open");
  expect(panel.render(40).join("\n")).toContain("line 0");
  expect(panel.render(40).join("\n")).not.toContain("line 19");
  panel.handleInput("\x1b[F");
  expect(panel.render(40).join("\n")).toContain("line 19");
  panel.handleInput("\x1b[H");
  expect(panel.render(40).join("\n")).toContain("line 0");
  panel.handleInput("\x1b[6~");
  expect(panel.render(40).join("\n")).toContain("line 1");
  terminal.rows = 6;
  panel.invalidate();
  for (const line of panel.render(5)) expect(visibleWidth(line)).toBeLessThanOrEqual(5);
  expect(renders).toBe(3);
  panel.handleInput("\x1b");
  await viewing;
});

test("viewer opens a centered overlay focused on the first item without editor writes", async () => {
  const panels: PromptPanel[] = [];
  const overlays: PromptOverlayOptions[] = [];
  const draft = "unsent\nraw";
  const ui: PromptViewerUi = {
    custom: <T>(factory: PromptBrowserFactory<T>, options: PromptOverlayOptions) => {
      overlays.push(options);
      return new Promise<T>((resolve) => {
        panels.push(factory({ terminal: { rows: 24 }, requestRender: () => {} }, plainTheme, {}, resolve));
      });
    },
  };
  const viewing = viewPrompt({
    ui,
    collections: { prompts: [{ text: draft, label: "Draft", turn: { kind: "draft" } }], outputs: [] },
    clipboard: unusedClipboard,
    selection: { kind: "read-only" },
  });
  expect(overlays).toEqual([
    {
      overlay: true,
      overlayOptions: { anchor: "center", width: "92%", maxHeight: "88%", margin: 1 },
    },
  ]);
  const panel = requireElement(panels, 0, "viewer did not open");
  expect(panel.render(100).join("\n")).toContain("\u25c6 Prompts");
  expect(panel.render(100).join("\n")).toContain("unsent");
  panel.handleInput("\x1b");
  await viewing;
});
