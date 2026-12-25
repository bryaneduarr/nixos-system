import type { Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth } from "@earendil-works/pi-tui";
import type { ToolActivityUsage } from "../../activity/parsing/subagent-metadata.ts";
import type { ToolActivity } from "../../activity/tool-activity.ts";
import { listRow, THEME_DIM, THEME_MUTED, TRUNCATION_MARK } from "../../split-view/split-view-frame.ts";
import { padCell } from "../../split-view/split-view-layout.ts";
import { TASK_TOOL_NAME } from "../../subagents/roles/task-roles.ts";
import { formatDuration, formatTokens } from "../../values/format-measures.ts";
import {
  contextUsageLabel,
  modelShortLabel,
  readSubagentElapsed,
  readSubagentStatus,
  SUBAGENT_STATUS_TEXT,
  spentTokensLabel,
} from "../activity-labels.ts";
import { EMPTY_VALUE_LABEL } from "../detail/detail-content.ts";
import type { InspectorNavigation } from "../navigation/inspector-navigation.ts";

export const TWO_SPACES = "  ";
const ROW_NUMBER_WIDTH = 2;

const SUBAGENT_TABLE_COLUMNS: readonly SubagentTableColumn[] = [
  { key: "number", width: 3 },
  { key: "status", width: 10 },
  { key: "time", width: 11 },
  { key: "context", width: 19 },
  { key: "spent", width: 7 },
  { key: "model", width: 24 },
  { key: "reasoning", width: 9 },
];

const SUBAGENT_TABLE_HEADINGS: SubagentTableCells = {
  number: "#",
  status: "STATUS",
  time: "TIME",
  context: "CONTEXT",
  spent: "SPENT",
  model: "MODEL",
  reasoning: "REASONING",
};

const SUBAGENT_TABLE_HINT = "\u2191/\u2193 move  l or enter open";

export type SubagentSelection = { readonly kind: "selected"; readonly id: string } | { readonly kind: "none" };

interface SubagentListOptions {
  readonly rows: readonly ToolActivity[];
  readonly width: number;
  readonly height: number;
  readonly scroll: number;
  readonly selection: SubagentSelection;
  readonly theme: Pick<Theme, "fg" | "bg">;
}

interface SubagentTableCells {
  readonly number: string;
  readonly status: string;
  readonly time: string;
  readonly context: string;
  readonly spent: string;
  readonly model: string;
  readonly reasoning: string;
}

interface SubagentTableColumn {
  readonly key: keyof SubagentTableCells;
  readonly width: number;
}

export function isSubagentSelected(row: ToolActivity, selection: SubagentSelection): boolean {
  return selection.kind === "selected" && row.id === selection.id;
}

export function clampSubagentSelection(
  subagents: readonly ToolActivity[],
  selection: SubagentSelection,
): SubagentSelection {
  if (subagents.some((row) => isSubagentSelected(row, selection))) return selection;
  const lastSubagent = subagents.at(-1);
  return lastSubagent ? { kind: "selected", id: lastSubagent.id } : { kind: "none" };
}

function readSubagentTableCells(row: ToolActivity, rowNumber: number, theme: Pick<Theme, "fg">): SubagentTableCells {
  const status = SUBAGENT_STATUS_TEXT[readSubagentStatus(row)];
  return {
    number: String(rowNumber).padStart(ROW_NUMBER_WIDTH, "0"),
    status: theme.fg(status.color, status.label),
    time: formatDuration(readSubagentElapsed(row)),
    context: contextUsageLabel(row.usage, row.model),
    spent: spentTokensLabel(row.usage),
    model: modelShortLabel(row.model),
    reasoning: row.thinkingLevel.state === "present" ? row.thinkingLevel.value : EMPTY_VALUE_LABEL,
  };
}

export function readSubagentToOpen(
  navigation: Pick<InspectorNavigation, "page" | "subagentSelection" | "currentRow">,
): SubagentSelection {
  if (navigation.page === "subagents") return navigation.subagentSelection;

  const lookup = navigation.currentRow();
  if (!lookup.found || lookup.row.entry.toolName !== TASK_TOOL_NAME) return { kind: "none" };

  return { kind: "selected", id: lookup.row.entry.id };
}

function reportedTotalTokens(usage: ToolActivityUsage): number {
  return usage.usageState === "reported" ? usage.usage.totalTokens : 0;
}

function subagentSummaryLine(rows: readonly ToolActivity[]): string {
  const runningCount = rows.filter((row) => readSubagentStatus(row) === "running").length;
  const totalTokens = rows.reduce((total, row) => total + reportedTotalTokens(row.usage), 0);
  const counts = `${rows.length} subagents  ${runningCount} running  ${formatTokens(totalTokens)} tokens spent`;
  return `${counts}    ${SUBAGENT_TABLE_HINT}`;
}

function subagentTableLine(cells: SubagentTableCells): string {
  return SUBAGENT_TABLE_COLUMNS.map((column) => padCell(cells[column.key], column.width)).join(TWO_SPACES);
}

export function renderSubagentList({ rows, width, height, scroll, selection, theme }: SubagentListOptions): string[] {
  const output = [
    theme.fg(THEME_MUTED, truncateToWidth(subagentSummaryLine(rows), width, TRUNCATION_MARK, true)),
    theme.fg(THEME_DIM, truncateToWidth(subagentTableLine(SUBAGENT_TABLE_HEADINGS), width, TRUNCATION_MARK, true)),
  ];
  for (const [index, row] of rows.slice(scroll, scroll + height).entries()) {
    const line = subagentTableLine(readSubagentTableCells(row, scroll + index + 1, theme));
    output.push(listRow({ text: line, width, isSelected: isSubagentSelected(row, selection), theme }));
  }
  return output;
}
