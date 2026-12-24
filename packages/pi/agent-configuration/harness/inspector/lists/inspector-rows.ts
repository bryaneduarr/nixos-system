import { activityStore } from "../../activity/activity-store.ts";
import type { SubToolActivity } from "../../activity/parsing/subagent-metadata.ts";
import { MESSAGE_ACTIVITY_NAME, type ToolActivity } from "../../activity/tool-activity.ts";
import { isToolCallEntry } from "../activity-labels.ts";
import type { InspectorPage } from "../navigation/inspector-navigation.ts";
import { isSubagentSelected, type SubagentSelection } from "./subagent-table.ts";

const ROW_KEY_SEPARATOR = "::";

export type InspectorRow =
  | { readonly level: "entry"; readonly entry: ToolActivity }
  | { readonly level: "sub"; readonly entry: ToolActivity; readonly sub: SubToolActivity };

export type InspectorRowLookup = { readonly found: true; readonly row: InspectorRow } | { readonly found: false };

interface InspectorRowsOptions {
  readonly page: InspectorPage;
  readonly expandedTasks: ReadonlySet<string>;
  readonly openedSubagent: SubagentSelection;
}

export type RowSelection = { readonly kind: "none" } | { readonly kind: "row"; readonly id: string };

function openedSubagentRows(openedSubagent: SubagentSelection): InspectorRow[] {
  const entry = activityStore.all().find((candidate) => isSubagentSelected(candidate, openedSubagent));
  if (!entry) return [];
  return [{ level: "entry", entry }, ...entry.sub.map((sub): InspectorRow => ({ level: "sub", entry, sub }))];
}

function isListedOnPage(page: Exclude<InspectorPage, "subagent">, entry: ToolActivity): boolean {
  switch (page) {
    case "history":
      return !isToolCallEntry(entry.toolName) && entry.toolName !== MESSAGE_ACTIVITY_NAME;
    case "tools":
    case "subagents":
      return isToolCallEntry(entry.toolName);
  }
}

export function buildInspectorRows({ page, expandedTasks, openedSubagent }: InspectorRowsOptions): InspectorRow[] {
  if (page === "subagent") return openedSubagentRows(openedSubagent);

  const rows: InspectorRow[] = [];
  for (const entry of activityStore.all()) {
    if (!isListedOnPage(page, entry)) continue;

    rows.push({ level: "entry", entry });
    if (!expandedTasks.has(entry.id)) continue;
    for (const sub of entry.sub) rows.push({ level: "sub", entry, sub });
  }
  return rows;
}

export function findRowAt(rows: readonly InspectorRow[], index: number): InspectorRowLookup {
  const row = rows[index];
  return row ? { found: true, row } : { found: false };
}

export function rowKey(row: InspectorRow): string {
  return row.level === "sub" ? `${row.entry.id}${ROW_KEY_SEPARATOR}${row.sub.id}` : row.entry.id;
}

export function isRowSelected(row: InspectorRow, selection: RowSelection): boolean {
  return selection.kind === "row" && rowKey(row) === selection.id;
}
