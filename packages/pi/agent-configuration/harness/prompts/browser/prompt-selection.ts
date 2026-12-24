import type { SelectionAnchor } from "./prompt-navigation.ts";
import { type Grapheme, NEWLINE_CHARACTER, TEXT_START_OFFSET } from "./prompt-rows.ts";

const WORD_CHARACTER_PATTERN = /[\p{L}\p{N}_]/u;
const WHITESPACE_ONLY_PATTERN = /^\s+$/u;

export type TextRange = [number, number];

export type SelectionRangeLookup = { readonly found: true; readonly range: TextRange } | { readonly found: false };

export type SelectedTextLookup = { readonly found: true; readonly text: string } | { readonly found: false };

export function findLineEdgeIndex(units: readonly Grapheme[], line: TextRange, toLineEnd: boolean): number {
  const [lineStart, lineEnd] = line;
  const firstIndex = units.findIndex((unit) => unit.start >= lineStart);
  if (!toLineEnd) return firstIndex;
  let index = firstIndex;
  for (const [offset, unit] of units.entries()) {
    if (offset < firstIndex) continue;
    if (unit.start >= lineEnd) break;
    if (!unit.text.includes(NEWLINE_CHARACTER)) index = offset;
  }
  return index;
}

function lineRangeAt(text: string, offset: number): TextRange {
  const start = offset === 0 ? 0 : text.lastIndexOf(NEWLINE_CHARACTER, offset - 1) + 1;
  const newline = text.indexOf(NEWLINE_CHARACTER, offset);
  return [start, newline < 0 ? text.length : newline + 1];
}

export function findLineRange(text: string, units: readonly Grapheme[], index: number): TextRange {
  const unit = units[index];
  if (unit === undefined) return lineRangeAt(text, TEXT_START_OFFSET);
  return lineRangeAt(text, unit.start);
}

export function findSelectionSpan(units: readonly Grapheme[], low: number, high: number): TextRange {
  const first = units[low];
  const last = units[high];
  if (first === undefined || last === undefined) return [0, 0];
  return [first.start, last.end];
}

function isWordUnit(units: readonly Grapheme[], index: number): boolean {
  const unit = units[index];
  return unit !== undefined && WORD_CHARACTER_PATTERN.test(unit.text);
}

function isSpaceUnit(units: readonly Grapheme[], index: number): boolean {
  const unit = units[index];
  return unit !== undefined && WHITESPACE_ONLY_PATTERN.test(unit.text);
}

function findNextWordStart(units: readonly Grapheme[], cursor: number): number {
  let index = cursor;
  const kind = isWordUnit(units, index);
  while (index < units.length && !isSpaceUnit(units, index) && isWordUnit(units, index) === kind) index++;
  while (index < units.length && isSpaceUnit(units, index)) index++;
  return index;
}

function findPreviousWordStart(units: readonly Grapheme[], cursor: number): number {
  let index = cursor - 1;
  while (index > 0 && isSpaceUnit(units, index)) index--;
  const kind = isWordUnit(units, index);
  while (index > 0 && !isSpaceUnit(units, index - 1) && isWordUnit(units, index - 1) === kind) index--;
  return index;
}

export function findWordIndex(units: readonly Grapheme[], cursor: number, direction: number): number {
  return direction > 0 ? findNextWordStart(units, cursor) : findPreviousWordStart(units, cursor);
}

export function isSameSelectionAnchor(first: SelectionAnchor, second: SelectionAnchor): boolean {
  if (!first.found || !second.found) return first.found === second.found;
  return first.index === second.index;
}
