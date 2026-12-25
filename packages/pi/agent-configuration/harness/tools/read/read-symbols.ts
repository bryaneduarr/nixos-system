import { dirname } from "node:path";
import { escapeRegExp, takeLinesWithinBudget, withLineNumbers } from "../../values/text-lines.ts";
import type { BackendToolResult } from "../backend-tools.ts";
import { runArgv } from "../tool-process.ts";
import {
  DECLARATION_KEYWORDS,
  DECLARATION_MODIFIERS,
  INDENTED_LINE_PATTERN,
  type LoadedFile,
  MAX_READ_CHARS,
  METHOD_DECLARATION_PATTERN,
  METHOD_MODIFIERS,
  OUTLINE_MAX_LINES,
  STRUCTURE_SYMBOL_LIMIT,
  SYMBOL_DECLARATION_PATTERN,
  SYMBOL_FALLBACK_LINE_SPAN,
  SYMBOL_SCAN_LINE_LIMIT,
  type SymbolLineLookup,
  type SymbolRangeLookup,
} from "./read-request.ts";

export function readLineRange(file: LoadedFile, startLine: number, lineCount: number): string {
  const total = file.lines.length;
  const startIndex = Math.min(startLine - 1, total);
  const requestedEndIndex = Math.min(total, startIndex + lineCount);
  const selectedLines = takeLinesWithinBudget(file.lines.slice(startIndex, requestedEndIndex), MAX_READ_CHARS);
  const endIndex = startIndex + selectedLines.length;
  const remaining = total - endIndex;
  const note = remaining > 0 ? `\n\n[${remaining} more lines. Use read with offset=${endIndex + 1} to continue.]` : "";
  return [
    `${file.displayPath} (lines ${startIndex + 1}-${endIndex} of ${total})`,
    withLineNumbers(selectedLines, startIndex + 1) + note,
  ].join("\n\n");
}

function braceDepthChange(line: string): number {
  let change = 0;
  for (const character of line) {
    if (character === "{") change += 1;
    else if (character === "}") change -= 1;
  }
  return change;
}

function findSymbolEnd(lines: readonly string[], start: number): number {
  let depth = 0;
  let seenBrace = false;
  for (const [offset, line] of lines.slice(start).entries()) {
    depth += braceDepthChange(line);
    seenBrace = seenBrace || line.includes("{");
    const isBlockClosed = seenBrace && depth <= 0;
    const isUnbracedLimitReached = !seenBrace && offset >= SYMBOL_SCAN_LINE_LIMIT;
    if (isBlockClosed || isUnbracedLimitReached) return start + offset;
  }
  return Math.min(lines.length - 1, start + SYMBOL_FALLBACK_LINE_SPAN);
}

function declarationPattern(symbol: string): RegExp {
  const name = escapeRegExp(symbol);
  return new RegExp(
    `^\\s*${DECLARATION_MODIFIERS}(?:${DECLARATION_KEYWORDS})\\s+${name}\\b|^\\s*${METHOD_MODIFIERS}${name}\\s*\\(`,
  );
}

function findSymbolRange(lines: readonly string[], symbol: string): SymbolRangeLookup {
  const pattern = declarationPattern(symbol);
  const start = lines.findIndex((line) => pattern.test(line));
  if (start === -1) return { found: false };
  return { found: true, start, end: findSymbolEnd(lines, start) };
}

function symbolOnLine(line: string): SymbolLineLookup {
  const declaration = SYMBOL_DECLARATION_PATTERN.exec(line);
  if (declaration !== null && declaration[1] !== undefined) return { found: true, name: declaration[1] };
  if (!INDENTED_LINE_PATTERN.test(line)) return { found: false };
  const method = METHOD_DECLARATION_PATTERN.exec(line);
  if (method === null) return { found: false };
  return method[1] === undefined ? { found: false } : { found: true, name: `${method[1]}()` };
}

export function listSymbols(lines: readonly string[]): string[] {
  const symbols: string[] = [];
  for (const [index, line] of lines.entries()) {
    if (symbols.length >= STRUCTURE_SYMBOL_LIMIT) break;
    const symbol = symbolOnLine(line);
    if (symbol.found) symbols.push(`${index + 1}: ${symbol.name}`);
  }
  return symbols;
}

export async function outlineFile(absolutePath: string): Promise<BackendToolResult> {
  const result = await runArgv(dirname(absolutePath), ["ast-grep", "outline", absolutePath], {
    kind: "uncancellable",
  });
  if (result.code !== 0) return { found: false };

  const [, ...items] = result.stdout.trimEnd().split("\n");
  if (items.length === 0) return { found: false };

  const listed = items.slice(0, OUTLINE_MAX_LINES).map((item) => item.trimStart());
  const shown = takeLinesWithinBudget(listed, MAX_READ_CHARS);
  const omitted = items.length - shown.length;
  const omittedNote = omitted > 0 ? [`... ${omitted} more items`] : [];
  return { found: true, text: [...shown, ...omittedNote].join("\n") };
}

export function readSymbolSection(file: LoadedFile, symbol: string): string {
  const range = findSymbolRange(file.lines, symbol.trim());
  if (!range.found) {
    return `Symbol "${symbol}" not found in ${file.displayPath}.`;
  }
  return readLineRange(file, range.start + 1, range.end - range.start + 1);
}
