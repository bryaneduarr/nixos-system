import { activityStore } from "../../activity/activity-store.ts";
import type { ToolActivity } from "../../activity/tool-activity.ts";
import type { SplitViewFocus } from "../../split-view/split-view-layout.ts";
import { TASK_TOOL_NAME } from "../../subagents/roles/task-roles.ts";
import { DEFAULT_ARTIFACT, type DetailArtifact } from "../detail/detail-lines.ts";
import { clampDetailScroll } from "../lists/inspector-pages.ts";
import {
  buildInspectorRows,
  findRowAt,
  type InspectorRow,
  type InspectorRowLookup,
  isRowSelected,
  type RowSelection,
  rowKey,
} from "../lists/inspector-rows.ts";
import { isSubagentSelected, type SubagentSelection } from "../lists/subagent-table.ts";

const DETAIL_SCROLL_TO_END = Number.MAX_SAFE_INTEGER;
export const PAGE_STEP_CHROME_ROWS = 2;
const SUBAGENT_STEP_CHROME_ROWS = 3;
const SUBAGENT_JUMP_CHROME_ROWS = 2;

interface InspectorNavigationOptions {
  readonly bodyHeight: () => number;
  readonly detailLength: () => number;
  readonly changed: () => void;
}

export type InspectorPage = "tools" | "subagents" | "subagent" | "history";

export interface InspectorNavigation {
  selection: RowSelection;
  focus: SplitViewFocus;
  detailScroll: number;
  artifact: DetailArtifact;
  page: InspectorPage;
  readonly expandedTasks: Set<string>;
  subagentSelection: SubagentSelection;
  openedSubagent: SubagentSelection;
  subagentScroll: number;
  detailViewportHeight: number;
  listScroll: number;
  buildRows(): InspectorRow[];
  subagentEntries(): ToolActivity[];
  selectedIndex(rows: InspectorRow[]): number;
  currentRow(): InspectorRowLookup;
  syncSelection(rows: InspectorRow[]): void;
  adjustSubagentCollapse(direction: "left" | "right"): boolean;
  select(id: string): void;
  step(delta: number): void;
  jump(where: "start" | "end"): void;
}

export type ListInspectorPage = Exclude<InspectorPage, "subagents">;

function adjustSubagentCollapse(
  navigation: InspectorNavigation,
  options: InspectorNavigationOptions,
  direction: "left" | "right",
): boolean {
  const lookup = navigation.currentRow();
  if (!lookup.found) return false;
  const entry = lookup.row.entry;
  if (entry.toolName !== TASK_TOOL_NAME || entry.sub.length === 0) return false;

  if (direction === "left") {
    navigation.expandedTasks.delete(entry.id);
    navigation.selection = { kind: "row", id: entry.id };
    navigation.detailScroll = 0;
  } else {
    navigation.expandedTasks.add(entry.id);
    const last = entry.sub.at(-1);
    navigation.selection = { kind: "row", id: last ? rowKey({ level: "sub", entry, sub: last }) : entry.id };
    navigation.detailScroll = DETAIL_SCROLL_TO_END;
  }
  options.changed();
  return true;
}

function stepSubagents(navigation: InspectorNavigation, options: InspectorNavigationOptions, delta: number): void {
  const rows = navigation.subagentEntries();
  if (rows.length === 0) return;
  const current = Math.max(
    0,
    rows.findIndex((row) => isSubagentSelected(row, navigation.subagentSelection)),
  );
  const next = Math.max(0, Math.min(rows.length - 1, current + delta));
  const nextRow = rows[next];
  if (nextRow) navigation.subagentSelection = { kind: "selected", id: nextRow.id };
  const pageRows = Math.max(1, options.bodyHeight() - SUBAGENT_STEP_CHROME_ROWS);
  const maxScroll = Math.max(0, rows.length - pageRows);
  navigation.subagentScroll = Math.min(maxScroll, Math.max(0, next - pageRows + 1));
  options.changed();
}

function jumpInspector(
  navigation: InspectorNavigation,
  options: InspectorNavigationOptions,
  where: "start" | "end",
): void {
  if (navigation.page === "subagents") {
    const rows = navigation.subagentEntries();
    const row = where === "start" ? rows[0] : rows[rows.length - 1];
    if (row) {
      navigation.subagentSelection = { kind: "selected", id: row.id };
      const pageRows = Math.max(1, options.bodyHeight() - SUBAGENT_JUMP_CHROME_ROWS);
      navigation.subagentScroll = where === "start" ? 0 : Math.max(0, rows.length - pageRows);
      options.changed();
    }
    return;
  }
  if (navigation.focus === "list") {
    const rows = navigation.buildRows();
    const row = where === "start" ? rows[0] : rows[rows.length - 1];
    if (row) navigation.select(rowKey(row));
    return;
  }
  const viewport = navigation.detailViewportHeight || options.bodyHeight();
  navigation.detailScroll = where === "start" ? 0 : Math.max(0, options.detailLength() - viewport);
  options.changed();
}

export function createInspectorNavigation(options: InspectorNavigationOptions): InspectorNavigation {
  const navigation: InspectorNavigation = {
    selection: { kind: "none" },
    focus: "list",
    detailScroll: 0,
    artifact: DEFAULT_ARTIFACT,
    page: "tools",
    expandedTasks: new Set<string>(),
    subagentSelection: { kind: "none" },
    openedSubagent: { kind: "none" },
    subagentScroll: 0,
    detailViewportHeight: 0,
    listScroll: 0,
    buildRows: () => buildInspectorRows(navigation),
    subagentEntries: () => activityStore.all().filter((entry) => entry.toolName === TASK_TOOL_NAME),
    selectedIndex: (rows) => {
      const index = rows.findIndex((row) => isRowSelected(row, navigation.selection));
      return Math.max(index, 0);
    },
    currentRow: () => {
      const rows = navigation.buildRows();
      return findRowAt(rows, navigation.selectedIndex(rows));
    },
    syncSelection: (rows) => {
      const lastRow = rows[rows.length - 1];
      if (rows.length === 0) {
        navigation.selection = { kind: "none" };
      } else if (!rows.some((row) => isRowSelected(row, navigation.selection)) && lastRow) {
        navigation.selection = { kind: "row", id: rowKey(lastRow) };
      }
    },
    adjustSubagentCollapse: (direction) => adjustSubagentCollapse(navigation, options, direction),
    select: (id) => {
      if (navigation.selection.kind === "row" && navigation.selection.id === id) return;
      navigation.selection = { kind: "row", id };
      navigation.detailScroll = 0;
      navigation.artifact = DEFAULT_ARTIFACT;
      options.changed();
    },
    step: (delta) => {
      if (navigation.page === "subagents") {
        stepSubagents(navigation, options, delta);
        return;
      }
      if (navigation.focus === "list") {
        const rows = navigation.buildRows();
        const next = Math.max(0, Math.min(rows.length - 1, navigation.selectedIndex(rows) + delta));
        const row = rows[next];
        if (row) navigation.select(rowKey(row));
        return;
      }
      const viewport = navigation.detailViewportHeight || options.bodyHeight();
      navigation.detailScroll = clampDetailScroll(navigation.detailScroll + delta, options.detailLength(), viewport);
      options.changed();
    },
    jump: (where) => jumpInspector(navigation, options, where),
  };
  return navigation;
}
