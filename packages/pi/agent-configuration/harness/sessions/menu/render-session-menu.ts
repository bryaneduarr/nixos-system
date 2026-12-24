import { basename } from "node:path";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { type Input, matchesKey, rgbColor, truncateToWidth } from "@earendil-works/pi-tui";
import { THEME_ACCENT, THEME_MUTED } from "../../split-view/split-view-frame.ts";
import { KEY_CTRL_C, KEY_DOWN, KEY_ENTER, KEY_ESCAPE, KEY_J, KEY_K, KEY_UP } from "../../split-view/terminal-keys.ts";
import type { ValueState } from "../../values/value-state.ts";
import { type LiveSession, USAGE_STATE_MEASURED } from "../registry/session-row.ts";

const MENU_KEY_FILTER = "i";
const MENU_NEW_SESSION_INPUTS: readonly string[] = ["n", "N"];
const CONTROL_CHARACTER_MAX = 0x1f;
const DELETE_CHARACTER = 0x7f;
const C1_CONTROL_MAX = 0x9f;
const DRAFT_STATUS_RGB = [255, 158, 68] as const;
const MENU_HEIGHT_RATIO = 0.7;
const MENU_CHROME_LINES = 11;
const MENU_LINES_PER_ROW = 2;
const MENU_FOOTER = "N New   i Filter   Esc Close";
export const MENU_FILTER_PROMPT = "Filter: ";
const MENU_FILTER_RENDER_MARGIN = 4;

type MenuKeyAction =
  | "stop-filtering"
  | "edit-filter"
  | "cancel"
  | "new-session"
  | "start-filtering"
  | "choose"
  | "move-selection";

export type MenuSelection = LiveSession | "new" | "cancel";

export interface SessionMenuTheme {
  readonly fg: Theme["fg"];
  readonly bold: Theme["bold"];
  readonly style: Theme["style"];
}

interface SessionMenuView {
  readonly width: number;
  readonly terminalRows: number;
  readonly theme: SessionMenuTheme;
  readonly rows: readonly LiveSession[];
  readonly selection: ValueState<string>;
  readonly pid: number;
  readonly filterLines: readonly string[];
  readonly refreshError: ValueState<string>;
}

export function chooseSelectedSession(visible: readonly LiveSession[], selection: ValueState<string>): MenuSelection {
  if (selection.state === "absent") return "cancel";
  const selectedId = selection.value;
  return visible.find((row) => row.identity === selectedId) ?? "cancel";
}

export function classifyMenuKey(data: string, filtering: boolean): MenuKeyAction {
  const isEscape = matchesKey(data, KEY_ESCAPE);
  const isEnter = matchesKey(data, KEY_ENTER);
  if (filtering) return isEscape || isEnter ? "stop-filtering" : "edit-filter";
  if (isEscape || matchesKey(data, KEY_CTRL_C)) return "cancel";
  if (MENU_NEW_SESSION_INPUTS.includes(data)) return "new-session";
  if (matchesKey(data, MENU_KEY_FILTER)) return "start-filtering";
  if (isEnter) return "choose";
  return "move-selection";
}

export function filterSessionRows(rows: readonly LiveSession[], query: string): LiveSession[] {
  const normalizedQuery = query.toLocaleLowerCase();
  return rows.filter((row) =>
    `${row.cwd} ${row.name} ${row.branch} ${row.status}`.toLocaleLowerCase().includes(normalizedQuery),
  );
}

export function keepOrChooseSelection(
  visible: readonly LiveSession[],
  selection: ValueState<string>,
  pid: number,
): ValueState<string> {
  const isSelectionVisible = selection.state === "present" && visible.some((row) => row.identity === selection.value);
  if (isSelectionVisible) return selection;
  const current = visible.find((row) => row.pid === pid);
  if (current) return { state: "present", value: current.identity };
  const first = visible[0];
  return first ? { state: "present", value: first.identity } : { state: "absent" };
}

function nextSelectionIndex(index: number, length: number, key: string): number {
  if (matchesKey(key, KEY_K) || matchesKey(key, KEY_UP)) return Math.max(0, index - 1);
  if (matchesKey(key, KEY_J) || matchesKey(key, KEY_DOWN)) return Math.min(length - 1, index + 1);
  return index;
}

export function moveSessionSelection(
  visible: readonly LiveSession[],
  selection: ValueState<string>,
  key: string,
): ValueState<string> {
  const index = selection.state === "present" ? visible.findIndex((row) => row.identity === selection.value) : -1;
  const target = visible[nextSelectionIndex(index, visible.length, key)];
  return target ? { state: "present", value: target.identity } : { state: "absent" };
}

function isControlCharacter(character: string): boolean {
  const code = character.codePointAt(0);
  if (code === undefined) return false;
  return code <= CONTROL_CHARACTER_MAX || (code >= DELETE_CHARACTER && code <= C1_CONTROL_MAX);
}

export function terminalLabel(text: string): string {
  return [...text].map((character) => (isControlCharacter(character) ? " " : character)).join("");
}

export function renderFilterLines(filter: Input, filtering: boolean, width: number): string[] {
  const isFilterVisible = filtering || filter.getValue() !== "";
  return isFilterVisible ? filter.render(Math.max(1, width - MENU_FILTER_RENDER_MARGIN)) : [];
}

function isHighlighted(view: SessionMenuView, row: LiveSession): boolean {
  return view.selection.state === "present" && view.selection.value === row.identity;
}

function renderRows(view: SessionMenuView, rows: readonly LiveSession[]): string[] {
  const lines: string[] = [];
  let cwd = "";
  for (const row of rows) {
    if (row.cwd !== cwd) {
      cwd = row.cwd;
      lines.push(view.theme.fg(THEME_MUTED, terminalLabel(basename(cwd) || cwd)));
    }
    const prefix = isHighlighted(view, row) ? "> " : "  ";
    const status =
      row.status === "draft" ? view.theme.style("draft", { fg: rgbColor(...DRAFT_STATUS_RGB) }) : row.status;
    const context = row.context.usageState === USAGE_STATE_MEASURED ? `${row.context.percent.toFixed(0)}%` : "unknown";
    const currentMarker = row.pid === view.pid ? " *" : "";
    lines.push(
      `${prefix}${terminalLabel(row.name)}${currentMarker}  ${status}  ${terminalLabel(row.branch)}  ${context}`,
    );
  }
  return lines;
}

function frameLines(view: SessionMenuView, lines: readonly string[]): string[] {
  const innerWidth = Math.max(1, view.width - 4);
  const borderWidth = Math.max(0, view.width - 2);
  const border = (text: string): string => view.theme.fg("borderMuted", text);
  const body = lines.map(
    (line) => `${border("\u2502")} ${truncateToWidth(line, innerWidth, "", true)} ${border("\u2502")}`,
  );
  return [
    border(`\u256d${"\u2500".repeat(borderWidth)}\u256e`),
    ...body,
    border(`\u2570${"\u2500".repeat(borderWidth)}\u256f`),
  ].map((line) => truncateToWidth(line, view.width));
}

export function renderSessionMenu(view: SessionMenuView): string[] {
  const selected = view.rows.findIndex((row) => isHighlighted(view, row));
  const lines = [view.theme.bold(view.theme.fg(THEME_ACCENT, "Pi sessions")), ...view.filterLines, ""];
  const count = Math.max(
    1,
    Math.floor((view.terminalRows * MENU_HEIGHT_RATIO - MENU_CHROME_LINES) / MENU_LINES_PER_ROW),
  );
  const start = Math.max(0, selected - Math.floor(count / 2));
  lines.push(...renderRows(view, view.rows.slice(start, start + count)));
  if (view.rows.length === 0) lines.push("No matching live Pi sessions");
  if (view.refreshError.state === "present") lines.push("", terminalLabel(view.refreshError.value));
  lines.push("", MENU_FOOTER);
  return frameLines(view, lines);
}
