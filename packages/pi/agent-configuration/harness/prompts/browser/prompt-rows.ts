import { visibleWidth } from "@earendil-works/pi-tui";
import type { PromptNavigation } from "./prompt-navigation.ts";

const RENDER_CACHE_LIMIT = 4;
const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const REPLACEMENT_CHARACTER = "\ufffd";
const TAB_DISPLAY_TEXT = "    ";

const UNSAFE_DISPLAY_CODE_RANGES: readonly (readonly [number, number])[] = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x202a, 0x202e],
  [0x2066, 0x2069],
];

const LINE_START_COLUMN = 0;
export const NEWLINE_CHARACTER = "\n";
const TAB_CHARACTER = "\t";
export const WHITESPACE_RUN_PATTERN = /\s+/g;
export const EMPTY_PROMPT_TEXT = "";
export const TEXT_START_OFFSET = 0;

export interface Grapheme {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

interface DisplayCell {
  readonly index: number;
  readonly text: string;
  readonly column: number;
  readonly width: number;
}

export type DisplayRow = readonly DisplayCell[];

interface DisplayRowCache {
  rows(units: readonly Grapheme[], width: number): readonly DisplayRow[];
  clear(): void;
}

function fitGraphemeToColumns(text: string, columns: number): Pick<DisplayCell, "text" | "width"> {
  const size = visibleWidth(text);
  if (size > columns) return { text: REPLACEMENT_CHARACTER, width: 1 };
  return { text, width: size };
}

function isUnsafeDisplayCode(code: number): boolean {
  return UNSAFE_DISPLAY_CODE_RANGES.some(([low, high]) => code >= low && code <= high);
}

export function safeDisplay(text: string): string {
  return Array.from(text, (character) => {
    if (character === TAB_CHARACTER) return TAB_DISPLAY_TEXT;
    return isUnsafeDisplayCode(character.charCodeAt(0)) ? REPLACEMENT_CHARACTER : character;
  }).join("");
}

export function wrapPrompt(units: readonly Grapheme[], width: number): DisplayRow[] {
  const columns = Math.max(1, width);
  const rows: DisplayRow[] = [];
  let row: DisplayCell[] = [];
  let column = 0;
  for (const [index, unit] of units.entries()) {
    if (unit.text.includes(NEWLINE_CHARACTER)) {
      row.push({ index, text: "", column, width: 0 });
      rows.push(row);
      row = [];
      column = 0;
      continue;
    }
    const displayed = fitGraphemeToColumns(safeDisplay(unit.text), columns);
    if (column + displayed.width > columns && row.length > 0) {
      rows.push(row);
      row = [];
      column = 0;
    }
    row.push({ index, text: displayed.text, column, width: displayed.width });
    column += displayed.width;
  }
  rows.push(row);
  return rows;
}

export function createDisplayRowCache(): DisplayRowCache {
  const rowsByWidth = new Map<number, DisplayRow[]>();
  return {
    rows(units: readonly Grapheme[], width: number): readonly DisplayRow[] {
      const cached = rowsByWidth.get(width);
      if (cached !== undefined) return cached;
      const wrapped = wrapPrompt(units, width);
      if (rowsByWidth.size >= RENDER_CACHE_LIMIT) rowsByWidth.clear();
      rowsByWidth.set(width, wrapped);
      return wrapped;
    },
    clear(): void {
      rowsByWidth.clear();
    },
  };
}

export function cursorRow(rows: readonly DisplayRow[], cursor: number): number {
  return Math.max(
    0,
    rows.findIndex((row) => row.some((cell) => cell.index === cursor)),
  );
}

function isCellEndingAfter(cell: DisplayCell, column: number): boolean {
  return cell.column + Math.max(1, cell.width) > column;
}

function findTargetCellIndex(target: DisplayRow, column: number, fallbackIndex: number): number {
  const cell = target.find((candidate) => isCellEndingAfter(candidate, column));
  if (cell !== undefined) return cell.index;
  const lastCell = target.at(-1);
  return lastCell === undefined ? fallbackIndex : lastCell.index;
}

function cursorColumn(row: DisplayRow, cursor: number): number {
  const cursorCell = row.find((cell) => cell.index === cursor);
  if (cursorCell === undefined) return LINE_START_COLUMN;
  return cursorCell.column;
}

export function moveVertical(navigation: PromptNavigation, rows: readonly DisplayRow[], delta: number): void {
  const current = cursorRow(rows, navigation.cursor);
  const currentRow = rows[current];
  if (currentRow === undefined) return;
  const column = cursorColumn(currentRow, navigation.cursor);
  const target = rows[Math.max(0, Math.min(rows.length - 1, current + delta))];
  if (target === undefined) return;
  navigation.move(findTargetCellIndex(target, column, navigation.units.length - 1));
}

export function segmentGraphemes(text: string): Grapheme[] {
  return Array.from(graphemeSegmenter.segment(text), (part) => ({
    text: part.segment,
    start: part.index,
    end: part.index + part.segment.length,
  }));
}
