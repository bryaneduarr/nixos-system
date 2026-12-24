import type { Theme } from "@earendil-works/pi-coding-agent";
import { MESSAGE_ACTIVITY_NAME } from "../../activity/tool-activity.ts";
import { listRow, THEME_ACCENT, THEME_TEXT } from "../../split-view/split-view-frame.ts";
import { padCell } from "../../split-view/split-view-layout.ts";
import { TASK_TOOL_NAME } from "../../subagents/roles/task-roles.ts";
import { toolLabel } from "../../tool-rendering/result-presentation.ts";
import { formatDuration, formatTime } from "../../values/format-measures.ts";
import { ACTIVE_MARKER } from "../../values/text-lines.ts";
import { readEndedAt, statusGlyph, toolTargetLabel, usageLabel } from "../activity-labels.ts";
import { NO_TEXT_LABEL, readArgumentText } from "../detail/detail-content.ts";
import type { InspectorRow } from "./inspector-rows.ts";
import { TWO_SPACES } from "./subagent-table.ts";

const LAST_CHILD_DISCLOSURE = "  \u2514\u2500 ";
const CHILD_DISCLOSURE = "  \u251c\u2500 ";
const EXPANDED_DISCLOSURE = "\u25be ";
const COLLAPSED_DISCLOSURE = "\u25b8 ";

interface ToolListOptions {
  readonly rows: readonly InspectorRow[];
  readonly width: number;
  readonly height: number;
  readonly scroll: number;
  readonly selected: number;
  readonly expandedTasks: ReadonlySet<string>;
  readonly theme: Pick<Theme, "fg" | "bg">;
}

interface ToolRowTextOptions {
  readonly row: InspectorRow;
  readonly expandedTasks: ReadonlySet<string>;
  readonly isSelected: boolean;
  readonly isLastChild: boolean;
  readonly theme: Pick<Theme, "fg">;
}

function isLastChildRow(row: InspectorRow, rows: readonly InspectorRow[], index: number): boolean {
  const nextRow = rows[index + 1];
  if (nextRow === undefined) return true;

  return nextRow.level !== "sub" || nextRow.entry.id !== row.entry.id;
}

function rowDisclosure(row: InspectorRow, expandedTasks: ReadonlySet<string>, isLastChild: boolean): string {
  if (row.level === "sub") return isLastChild ? LAST_CHILD_DISCLOSURE : CHILD_DISCLOSURE;
  if (row.entry.sub.length === 0) return TWO_SPACES;
  return expandedTasks.has(row.entry.id) ? EXPANDED_DISCLOSURE : COLLAPSED_DISCLOSURE;
}

function rowElapsedLabel(row: InspectorRow): string {
  const startedAt = row.level === "sub" ? row.sub.startedAt : row.entry.startedAt;
  const endedAt = readEndedAt(row);
  const endTime = endedAt.state === "present" ? endedAt.value : Date.now();
  return formatDuration(Math.max(0, endTime - startedAt));
}

function rowStartTimeLabel(row: InspectorRow, call: { readonly toolName: string; readonly startedAt: number }): string {
  const isSubagentCall = row.level === "sub" || call.toolName === TASK_TOOL_NAME;
  return isSubagentCall ? `  ${formatTime(call.startedAt)}` : "";
}

function rowUsageLabel(row: InspectorRow, tool: string): string {
  if (row.level === "sub" || tool !== TASK_TOOL_NAME) return "";
  return `  ${usageLabel(row.entry.usage, row.entry.model)}`;
}

function toolRowText({ row, expandedTasks, isSelected, isLastChild, theme }: ToolRowTextOptions): string {
  const call = row.level === "sub" ? row.sub : row.entry;
  const target = toolTargetLabel(call.toolName, call.args, row.entry.text);

  if (call.toolName === MESSAGE_ACTIVITY_NAME) {
    const number = readArgumentText(call.args, "number");
    const heading = number.state === "present" ? `MESSAGE ${number.value}` : "MESSAGE ";
    return theme.fg(THEME_ACCENT, `${ACTIVE_MARKER}${heading}  ${target || NO_TEXT_LABEL}`);
  }

  const prefix = call.toolName === TASK_TOOL_NAME ? "SUBAGENT " : "";
  const startTime = rowStartTimeLabel(row, call);
  const label = `${prefix}${toolLabel(call.toolName)}${startTime}  ${rowElapsedLabel(row)}${rowUsageLabel(row, call.toolName)}  ${target}`;
  const disclosure = rowDisclosure(row, expandedTasks, isLastChild);
  return `${statusGlyph(call.status, theme)} ${disclosure}${theme.fg(isSelected ? THEME_ACCENT : THEME_TEXT, label)}`;
}

export function renderToolList({
  rows,
  width,
  height,
  scroll,
  selected,
  expandedTasks,
  theme,
}: ToolListOptions): string[] {
  const out: string[] = [];
  for (let index = 0; index < height; index += 1) {
    const row = rows[scroll + index];
    if (!row) {
      out.push(padCell("", width));
      continue;
    }
    const isSelected = scroll + index === selected;
    const isLastChild = isLastChildRow(row, rows, scroll + index);
    const text = toolRowText({ row, expandedTasks, isSelected, isLastChild, theme });
    out.push(listRow({ text, width, isSelected, theme }));
  }
  return out;
}
