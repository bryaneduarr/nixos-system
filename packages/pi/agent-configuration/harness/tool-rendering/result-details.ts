import type { Theme } from "@earendil-works/pi-coding-agent";
import type { ToolActivity } from "../activity/tool-activity.ts";
import { THEME_MUTED } from "../split-view/split-view-frame.ts";
import {
  EDIT_TOOL_NAME,
  type HarnessTool,
  READ_TOOL_NAME,
  RUN_TOOL_NAME,
  SEARCH_TOOL_NAME,
} from "../tools/harness-tools.ts";
import { SEARCH_STRATEGY_LABEL } from "../tools/search/search-result.ts";
import { firstLine, oneLine } from "../values/text-lines.ts";

export const PRESENTATION_RUNNING_LABEL = "Running...";
export const FAILED_LABEL = "Failed";
export const ERROR_DETAIL_FALLBACK = "error";
export const OK_DETAIL_FALLBACK = "ok";
export const DONE_DETAIL_LABEL = "Done";
export const ELAPSED_TIME_LABEL = "Time: ";

const SEARCH_SECTION_TITLES: ReadonlySet<string> = new Set([
  "Definition:",
  "Files:",
  "Tests:",
  "References:",
  "History:",
  "Symbols:",
  "Head:",
]);

function isSearchMetadataLine(line: string): boolean {
  const isEmpty = line === "";
  const isSearchHeader = line.startsWith("search ") || line.startsWith(SEARCH_STRATEGY_LABEL);
  const isSectionTitle = SEARCH_SECTION_TITLES.has(line);
  const isAdditionalNote = line.startsWith("Additional ");
  const isFullOutputNote = line.startsWith("Full output:");
  const isBracketedNote = line.startsWith("[") && line.endsWith("]");
  return isEmpty || isSearchHeader || isSectionTitle || isAdditionalNote || isFullOutputNote || isBracketedNote;
}

function countSearchEntries(text: string): number {
  return text
    .split(/\r?\n/)
    .map((raw) => raw.trim())
    .filter((line) => !isSearchMetadataLine(line)).length;
}

function editDetail(text: string): string {
  const diff = /\+(\d+) -(\d+)/.exec(text);
  if (diff) return `+${diff[1]} -${diff[2]}`;
  if (text.startsWith("Moved:")) {
    const movedPath = text.split(/\r?\n/)[1];
    return movedPath === undefined ? "Moved" : movedPath.trim();
  }
  return DONE_DETAIL_LABEL;
}

export function elapsedLine(entry: ToolActivity, theme: Theme): string {
  const endedAt = entry.endedAt.state === "present" ? entry.endedAt.value : Date.now();
  const elapsedMs = Math.max(0, endedAt - entry.startedAt);
  const elapsedLabel = elapsedMs < 1000 ? `${elapsedMs} ms` : `${(elapsedMs / 1000).toFixed(1)} s`;
  return theme.fg(THEME_MUTED, `${ELAPSED_TIME_LABEL}${elapsedLabel}`);
}

function runDetail(text: string): string {
  const exit = /^exit:\s*(-?\d+)/.exec(text);
  const parts: string[] = [exit ? `exit ${exit[1]}` : DONE_DETAIL_LABEL];
  const tsErrors = /TypeScript errors: (\d+)/.exec(text);
  if (tsErrors) parts.push(`TypeScript ${tsErrors[1]} errors`);
  const ending = /^exit:.*\r?\n(timed out|terminated)(?:\r?\n|$)/.exec(text);
  if (ending !== null && ending[1] !== undefined) parts.push(ending[1]);
  return parts.join(", ");
}

export function errorDetail(tool: HarnessTool, text: string): string[] {
  if (tool === RUN_TOOL_NAME && text.startsWith("exit:")) return [runDetail(text)];
  const line = firstLine(text);
  return [line ? oneLine(line) : ERROR_DETAIL_FALLBACK];
}

function readDetail(text: string): string {
  const head = firstLine(text);
  const structure = /\((\d+) lines, \d+ bytes\).*structure only/.exec(head);
  if (structure) return `${structure[1]} lines (structure)`;
  const range = /\(lines (\d+)-(\d+) of (\d+)\)/.exec(head);
  if (range) return `lines ${range[1]}-${range[2]} of ${range[3]}`;
  const total = /\((\d+) lines\)/.exec(head);
  if (total) return `${total[1]} lines`;
  return DONE_DETAIL_LABEL;
}

function searchDetail(text: string): string {
  const header = /^search ".*" \(([^)]+)\)/.exec(firstLine(text));
  if (/^No (?:matches|files|structural)/.test(text)) return "0 matches";
  const count = countSearchEntries(text);
  const headerKind = header === null ? undefined : header[1];
  const kind = headerKind !== undefined && !headerKind.includes("fallback") ? ` (${headerKind})` : "";
  return `${count} match${count === 1 ? "" : "es"}${kind}`;
}

export function successDetail(tool: HarnessTool, text: string): string[] {
  switch (tool) {
    case SEARCH_TOOL_NAME:
      return [searchDetail(text)];
    case READ_TOOL_NAME:
      return [readDetail(text)];
    case EDIT_TOOL_NAME:
      return [editDetail(text)];
    case RUN_TOOL_NAME:
      return [runDetail(text)];
    default:
      return tool satisfies never;
  }
}
