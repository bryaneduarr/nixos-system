const TRUNCATED_LINE_MARKER = "[line truncated]";
export const MAX_PREVIEW_CHARS = 6000;
export const MAX_PREVIEW_LINES = 160;
const PREVIEW_HEAD_LINES = 60;
const PREVIEW_TAIL_LINES = 20;
const LINE_BREAK_PATTERN = /\r?\n/;
export const ELLIPSIS = "...";
export const ACTIVE_MARKER = "\u25c6 ";
export const INACTIVE_MARKER = "\u25c7 ";
export const DOT_SEPARATOR = " \u00b7 ";

interface TextPreview {
  readonly text: string;
  readonly truncated: boolean;
}

export function splitLines(text: string): string[] {
  return text.split(LINE_BREAK_PATTERN);
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function omitMiddleLines(text: string): string {
  const lines = splitLines(text);
  const omitted = lines.length - PREVIEW_HEAD_LINES - PREVIEW_TAIL_LINES;
  if (omitted <= 0) return text;
  const head = lines.slice(0, PREVIEW_HEAD_LINES);
  const tail = lines.slice(-PREVIEW_TAIL_LINES);
  return [...head, `... ${omitted} lines omitted ...`, ...tail].join("\n");
}

function omitMiddleChars(text: string): string {
  const omitted = text.length - MAX_PREVIEW_CHARS;
  if (omitted <= 0) return text;
  const sideChars = MAX_PREVIEW_CHARS / 2;
  return [text.slice(0, sideChars), `... ${omitted} characters omitted ...`, text.slice(-sideChars)].join("\n");
}

export function previewText(text: string): TextPreview {
  const isShort = text.length <= MAX_PREVIEW_CHARS && splitLines(text).length <= MAX_PREVIEW_LINES;
  return isShort ? { text, truncated: false } : { text: omitMiddleChars(omitMiddleLines(text)), truncated: true };
}

export function takeLinesWithinBudget(lines: readonly string[], maxChars: number): string[] {
  const taken: string[] = [];
  let usedChars = 0;
  for (const line of lines) {
    const lineChars = line.length + 1;
    const exceedsBudget = usedChars + lineChars > maxChars;
    if (taken.length > 0 && exceedsBudget) break;
    taken.push(line.length > maxChars ? `${line.slice(0, maxChars)} ${TRUNCATED_LINE_MARKER}` : line);
    usedChars += lineChars;
  }
  return taken;
}

export function withLineNumbers(lines: readonly string[], startLine: number): string {
  const width = String(startLine + lines.length - 1).length;
  return lines
    .map((line, index) => {
      const lineNumber = String(startLine + index).padStart(width, " ");
      return `${lineNumber}: ${line}`;
    })
    .join("\n");
}

export function firstLine(text: string): string {
  const lineBreak = text.search(LINE_BREAK_PATTERN);
  return lineBreak < 0 ? text : text.slice(0, lineBreak);
}

export function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
