const TRUNCATED_LINE_MARKER = "[line truncated]";
export const MAX_TEXT_CHARS = 6000;
export const MAX_TEXT_LINES = 160;
const LINE_BREAK_PATTERN = /\r?\n/;
export const ELLIPSIS = "...";
export const ACTIVE_MARKER = "\u25c6 ";
export const INACTIVE_MARKER = "\u25c7 ";
export const DOT_SEPARATOR = " \u00b7 ";

interface ClampedText {
  readonly text: string;
  readonly omittedLines: number;
  readonly truncated: boolean;
}

interface HeadTailText {
  readonly text: string;
  readonly omittedLines: number;
}

export function splitLines(text: string): string[] {
  return text.split(LINE_BREAK_PATTERN);
}

export function clampLines(text: string, maxLines: number, maxChars: number): ClampedText {
  const lines = splitLines(text);
  const kept = lines.slice(0, maxLines);
  let clampedText = kept.join("\n");
  let truncated = lines.length > maxLines;
  if (clampedText.length > maxChars) {
    clampedText = clampedText.slice(0, maxChars);
    truncated = true;
  }
  return {
    text: clampedText,
    omittedLines: Math.max(0, lines.length - maxLines),
    truncated,
  };
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function headTail(text: string, head: number, tail: number): HeadTailText {
  const lines = splitLines(text);
  if (lines.length <= head + tail) {
    return { text: lines.join("\n"), omittedLines: 0 };
  }
  const omitted = lines.length - head - tail;
  return {
    text: [...lines.slice(0, head), `... ${omitted} lines omitted ...`, ...lines.slice(-tail)].join("\n"),
    omittedLines: omitted,
  };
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
