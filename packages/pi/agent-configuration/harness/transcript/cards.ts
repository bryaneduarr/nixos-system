import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  backgroundAnsi,
  foregroundAnsi,
  getTerminalColorMode,
  parseColor,
  stripTerminalSequences,
  styleText,
  type TerminalColorMode,
  truncateToWidth,
  visibleWidth,
} from "@earendil-works/pi-tui";
import { TUI_MODE } from "../split-view/terminal-keys.ts";
import { INPUT_CARD_RENDERER_KEY, MESSAGE_CARD_RENDERER_KEY } from "./pi-hook-keys.ts";

const RESET_STYLE = "\x1b[0m";
const FOREGROUND_RESET = "\x1b[39m";
const BACKGROUND_RESET = "\x1b[49m";
const BOTTOM_CORNER_COUNT = 2;
const EDITOR_BORDER_PATTERN = /^\u2500{3,}/;
const EDITOR_TOP_BORDER_INDEX = 0;
const CARD_SIDE_CHROME_WIDTH = 4;
const MIN_CARD_WIDTH = 12;
const CARD_BASE_TEXT_COLOR = "#cdd6f4";
const MUTED_BORDER_COLOR = "#45475a";
const MAUVE_TITLE_COLOR = "#cba6f7";
const ACTIVE_BLUE_COLOR = "#89b4fa";
const FAINT_BLUE_TINT: CardTint = { tintState: "tinted", color: "#292d42" };
const NO_TINT: CardTint = { tintState: "plain" };

const ROUNDED_FRAME: CardFrame = {
  topLeft: "\u256d\u2500",
  topRight: "\u256e",
  bottomLeft: "\u2570",
  bottomRight: "\u256f",
  horizontal: "\u2500",
  vertical: "\u2502",
};

const DASHED_FRAME: CardFrame = {
  topLeft: "+--",
  topRight: "+",
  bottomLeft: "+",
  bottomRight: "+",
  horizontal: "-",
  vertical: "|",
};

const CARD_STYLES: Readonly<Record<CardKind, CardStyle>> = {
  user: {
    title: " user ",
    borderColor: MUTED_BORDER_COLOR,
    titleColor: MAUVE_TITLE_COLOR,
    frame: ROUNDED_FRAME,
    tint: FAINT_BLUE_TINT,
  },
  agent: {
    title: " agent ",
    borderColor: MUTED_BORDER_COLOR,
    titleColor: MAUVE_TITLE_COLOR,
    frame: ROUNDED_FRAME,
    tint: NO_TINT,
  },
  input: {
    title: " input ",
    borderColor: ACTIVE_BLUE_COLOR,
    titleColor: ACTIVE_BLUE_COLOR,
    frame: ROUNDED_FRAME,
    tint: NO_TINT,
  },
  thinking: {
    title: " thinking ",
    borderColor: MUTED_BORDER_COLOR,
    titleColor: MAUVE_TITLE_COLOR,
    frame: DASHED_FRAME,
    tint: NO_TINT,
  },
};

interface CardFrame {
  readonly topLeft: string;
  readonly topRight: string;
  readonly bottomLeft: string;
  readonly bottomRight: string;
  readonly horizontal: string;
  readonly vertical: string;
}

type CardKind = "user" | "agent" | "input" | "thinking";

type MessageCardKind = Exclude<CardKind, "input">;

type CardTint = { readonly tintState: "tinted"; readonly color: string } | { readonly tintState: "plain" };

interface CardStyle {
  readonly title: string;
  readonly borderColor: string;
  readonly titleColor: string;
  readonly frame: CardFrame;
  readonly tint: CardTint;
}

function createRowTinter(tint: CardTint, mode: TerminalColorMode): (row: string) => string {
  if (tint.tintState === "plain") return (row) => row;
  const backgroundStart = backgroundAnsi(parseColor(tint.color), mode);
  return (row) => {
    const withBackgroundKept = row
      .replaceAll(RESET_STYLE, `${RESET_STYLE}${backgroundStart}`)
      .replaceAll(BACKGROUND_RESET, `${BACKGROUND_RESET}${backgroundStart}`);
    return `${backgroundStart}${withBackgroundKept}${RESET_STYLE}`;
  };
}

function cardFrameLines(style: CardStyle, bodyLines: readonly string[], width: number): string[] {
  const mode = getTerminalColorMode();
  const paintBorder = (text: string): string => styleText(text, { fg: parseColor(style.borderColor) }, mode);
  const title = styleText(style.title, { fg: parseColor(style.titleColor), bold: true }, mode);
  const contentWidth = width - CARD_SIDE_CHROME_WIDTH;
  const { topLeft, topRight, bottomLeft, bottomRight, horizontal, vertical } = style.frame;
  const titleFillWidth = Math.max(
    0,
    width - visibleWidth(topLeft) - visibleWidth(style.title) - visibleWidth(topRight),
  );
  const verticalRule = paintBorder(vertical);
  const baseTextStart = foregroundAnsi(parseColor(CARD_BASE_TEXT_COLOR), mode);
  const withBaseText = (line: string): string =>
    `${baseTextStart}${line.replaceAll(FOREGROUND_RESET, `${FOREGROUND_RESET}${baseTextStart}`)}`;

  const top = [paintBorder(topLeft), title, paintBorder(`${horizontal.repeat(titleFillWidth)}${topRight}`)].join("");
  const body = bodyLines.map(
    (line) =>
      `${verticalRule} ${withBaseText(truncateToWidth(line, contentWidth, "", true))}${RESET_STYLE} ${verticalRule}`,
  );
  const bottom = paintBorder(`${bottomLeft}${horizontal.repeat(width - BOTTOM_CORNER_COUNT)}${bottomRight}`);

  return [top, ...body, bottom].map(createRowTinter(style.tint, mode));
}

function trimBlankEdgeLines(lines: readonly string[]): string[] {
  const isFilled = (line: string): boolean => stripTerminalSequences(line).trim() !== "";
  const first = lines.findIndex(isFilled);
  const last = lines.findLastIndex(isFilled);
  return first < 0 ? [] : lines.slice(first, last + 1);
}

export function renderMessageCard(
  kind: MessageCardKind,
  width: number,
  renderContent: (contentWidth: number) => string[],
): string[] {
  if (width < MIN_CARD_WIDTH) return renderContent(width);

  const contentLines = trimBlankEdgeLines(renderContent(width - CARD_SIDE_CHROME_WIDTH));
  if (contentLines.length === 0) return [];
  return cardFrameLines(CARD_STYLES[kind], contentLines, width);
}

function findBottomBorderIndex(editorLines: readonly string[]): number {
  const borderIndex = editorLines.findLastIndex(
    (line, index) => index > EDITOR_TOP_BORDER_INDEX && EDITOR_BORDER_PATTERN.test(stripTerminalSequences(line)),
  );
  return borderIndex < 0 ? editorLines.length - 1 : borderIndex;
}

export function renderInputCard(width: number, renderEditor: (editorWidth: number) => string[]): string[] {
  if (width < MIN_CARD_WIDTH) return renderEditor(width);

  const editorLines = renderEditor(width - CARD_SIDE_CHROME_WIDTH);
  if (editorLines.length === 0) return editorLines;

  const bottomBorderIndex = findBottomBorderIndex(editorLines);
  const typedLines = editorLines.slice(EDITOR_TOP_BORDER_INDEX + 1, bottomBorderIndex);
  const linesBelowEditor = editorLines.slice(bottomBorderIndex + 1);
  return [...cardFrameLines(CARD_STYLES.input, typedLines.length > 0 ? typedLines : [""], width), ...linesBelowEditor];
}

export function installCardRenderers(pi: ExtensionAPI): void {
  pi.on("session_start", (_event, ctx) => {
    if (ctx.mode !== TUI_MODE) return;
    Reflect.set(globalThis, MESSAGE_CARD_RENDERER_KEY, renderMessageCard);
    Reflect.set(globalThis, INPUT_CARD_RENDERER_KEY, renderInputCard);
  });

  pi.on("session_shutdown", () => {
    Reflect.deleteProperty(globalThis, MESSAGE_CARD_RENDERER_KEY);
    Reflect.deleteProperty(globalThis, INPUT_CARD_RENDERER_KEY);
  });
}
