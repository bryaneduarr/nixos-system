import { randomUUID } from "node:crypto";
import type { ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import { wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { recordWarning } from "../activity/record-messages.ts";
import { TUI_MODE } from "../split-view/terminal-keys.ts";
import { BOX_SIDE_CHROME_WIDTH, boxLines, MAX_BOX_WIDTH } from "../tool-rendering/tool-box.ts";
import { plural } from "../values/format-measures.ts";
import { renderMessageCard } from "./cards.ts";
import { API_ERROR_RENDERER_KEY, THINKING_BOX_RENDERER_KEY, WARNING_RENDERER_KEY } from "./pi-hook-keys.ts";

const MARKDOWN_PUNCTUATION_PATTERN = /[!-'*-/:-@\\\]-`{-~]/g;
const TRANSCRIPT_PREVIEW_LINES = 3;
const API_ERROR_PREVIEW_TITLE = "API ERROR";
const WARNING_BOX_TITLE = "WARNING";

function escapeMarkdownPunctuation(text: string): string {
  return text.replace(MARKDOWN_PUNCTUATION_PATTERN, (character) => `\\${character}`);
}

export function previewTextLines(text: string, availableWidth: number): string[] {
  const textLines = wrapTextWithAnsi(text.trim(), Math.max(1, availableWidth)).filter((line) => line.trim() !== "");
  const hiddenLineCount = textLines.length - TRANSCRIPT_PREVIEW_LINES;
  const shownLines = textLines.slice(0, TRANSCRIPT_PREVIEW_LINES);
  return hiddenLineCount > 0 ? [...shownLines, `... ${plural(hiddenLineCount, "more line")}`] : shownLines;
}

function previewLines(title: string, text: string, availableWidth: number): string[] {
  return [title, ...previewTextLines(text, availableWidth)];
}

export function installApiErrorRenderer(pi: ExtensionAPI): void {
  pi.on("session_start", (_event, ctx) => {
    if (ctx.mode !== TUI_MODE) return;
    const renderApiError = (errorMessage: string, width: number): string[] =>
      previewLines(API_ERROR_PREVIEW_TITLE, errorMessage, width).map((line) => ctx.ui.theme.fg("error", line));
    Reflect.set(globalThis, API_ERROR_RENDERER_KEY, renderApiError);
  });

  pi.on("session_shutdown", () => {
    Reflect.deleteProperty(globalThis, API_ERROR_RENDERER_KEY);
  });
}

export function installThinkingBoxRenderer(pi: ExtensionAPI): void {
  pi.on("session_start", (_event, ctx) => {
    if (ctx.mode !== TUI_MODE) return;
    Reflect.set(
      globalThis,
      THINKING_BOX_RENDERER_KEY,
      (width: number, renderContent: (contentWidth: number) => string[]) =>
        renderMessageCard("thinking", width, renderContent),
    );
  });

  pi.on("session_shutdown", () => {
    Reflect.deleteProperty(globalThis, THINKING_BOX_RENDERER_KEY);
  });
}

export function thinkingPreviewMarkdown(thinking: string, availableWidth: number): string {
  return previewTextLines(thinking, availableWidth).map(escapeMarkdownPunctuation).join("\n");
}

export function createWarningRendererFactory(
  cwd: string,
  theme: Pick<Theme, "fg">,
): (warningMessage: string) => (width: number) => string[] {
  return (warningMessage) => {
    recordWarning({ id: `warning-${randomUUID()}`, message: warningMessage, cwd, occurredAt: Date.now() });
    return (width) => {
      const contentWidth = Math.max(1, Math.min(width, MAX_BOX_WIDTH) - BOX_SIDE_CHROME_WIDTH);
      const lines = previewTextLines(warningMessage, contentWidth);
      return ["", ...boxLines(width, WARNING_BOX_TITLE, lines).map((line) => theme.fg("warning", line))];
    };
  };
}

export function installWarningRenderer(pi: ExtensionAPI): void {
  pi.on("session_start", (_event, ctx) => {
    if (ctx.mode !== TUI_MODE) return;
    Reflect.set(globalThis, WARNING_RENDERER_KEY, createWarningRendererFactory(ctx.cwd, ctx.ui.theme));
  });

  pi.on("session_shutdown", () => {
    Reflect.deleteProperty(globalThis, WARNING_RENDERER_KEY);
  });
}
