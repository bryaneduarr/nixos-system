import type { Theme } from "@earendil-works/pi-coding-agent";
import type { ToolActivity } from "../../activity/tool-activity.ts";
import { pageTitle, splitPanes, THEME_DIM } from "../../split-view/split-view-frame.ts";
import {
  computeListScroll,
  DETAIL_TITLE_ROWS,
  type SplitViewFocus,
  type SplitViewGeometry,
} from "../../split-view/split-view-layout.ts";
import { wrappedDetail } from "../detail/build-detail.ts";
import type { DetailArtifact } from "../detail/detail-lines.ts";
import type { ListInspectorPage } from "../navigation/inspector-navigation.ts";
import { findRowAt, type InspectorRow } from "./inspector-rows.ts";
import {
  clampSubagentSelection,
  isSubagentSelected,
  renderSubagentList,
  type SubagentSelection,
} from "./subagent-table.ts";
import { renderToolList } from "./tool-list.ts";

const SUBAGENT_PAGE_HEADER_ROWS = 2;
export const BODY_TOP_ROW = 4;
export const SUBAGENT_LIST_TOP_ROW = 6;

const LIST_PAGE_TEXT: Readonly<Record<ListInspectorPage, { readonly title: string; readonly empty: string }>> = {
  tools: { title: "Tool calls", empty: "  No tool calls yet." },
  subagent: { title: "Subagent  \u2190 back to subagents", empty: "  This subagent is no longer recorded." },
  history: { title: "History", empty: "  No thinking, replies, usage, or warnings yet." },
};

const SUBAGENTS_PAGE_TEXT = { title: "Subagents", empty: "  No subagents have been spawned yet." } as const;

interface InspectorLayout {
  readonly leftWidth: number;
  readonly bodyTop: number;
  readonly bodyHeight: number;
  readonly listHeight: number;
  readonly twoPane: boolean;
  readonly rows: readonly InspectorRow[];
}

export type InspectorLayoutState =
  | { readonly kind: "laid-out"; readonly layout: InspectorLayout }
  | { readonly kind: "none" };

interface ToolsPageOptions {
  readonly page: ListInspectorPage;
  readonly focus: SplitViewFocus;
  readonly rows: readonly InspectorRow[];
  readonly selected: number;
  readonly expandedTasks: ReadonlySet<string>;
  readonly artifact: DetailArtifact;
  readonly listScroll: number;
  readonly detailScroll: number;
  readonly geometry: SplitViewGeometry;
  readonly theme: Theme;
}

interface ToolsPageResult {
  readonly lines: readonly string[];
  readonly layout: InspectorLayoutState;
  readonly listScroll: number;
  readonly detailScroll: number;
}

interface SubagentsPageOptions {
  readonly subagents: readonly ToolActivity[];
  readonly selection: SubagentSelection;
  readonly scroll: number;
  readonly width: number;
  readonly height: number;
  readonly theme: Theme;
}

interface SubagentsPageResult {
  readonly lines: readonly string[];
  readonly selection: SubagentSelection;
  readonly scroll: number;
}

export function clampDetailScroll(scroll: number, detailLength: number, viewportHeight: number): number {
  const maxScroll = Math.max(0, detailLength - viewportHeight);
  return Math.max(0, Math.min(scroll, maxScroll));
}

function buildToolsPageLayout(geometry: SplitViewGeometry, rows: readonly InspectorRow[]): InspectorLayoutState {
  return {
    kind: "laid-out",
    layout: {
      leftWidth: geometry.leftWidth,
      bodyTop: BODY_TOP_ROW,
      bodyHeight: geometry.twoPane ? geometry.height : geometry.listHeight + DETAIL_TITLE_ROWS + geometry.detailHeight,
      listHeight: geometry.listHeight,
      twoPane: geometry.twoPane,
      rows,
    },
  };
}

export function renderToolsPage({
  page,
  focus,
  rows,
  selected,
  expandedTasks,
  artifact,
  listScroll,
  detailScroll,
  geometry,
  theme,
}: ToolsPageOptions): ToolsPageResult {
  const pageText = LIST_PAGE_TEXT[page];
  const lines = [pageTitle(pageText.title, theme)];

  if (rows.length === 0) {
    lines.push(theme.fg(THEME_DIM, pageText.empty));
    return { lines, layout: { kind: "none" }, listScroll, detailScroll };
  }

  const clampedListScroll = computeListScroll({
    previous: listScroll,
    length: rows.length,
    height: geometry.listHeight,
    selected,
  });
  const listLines = renderToolList({
    rows,
    width: geometry.leftWidth,
    height: geometry.listHeight,
    scroll: clampedListScroll,
    selected,
    expandedTasks,
    theme,
  });
  const detail = wrappedDetail({
    lookup: findRowAt(rows, selected),
    width: Math.max(1, geometry.rightWidth),
    theme,
    artifact,
  });
  const clampedDetailScroll = clampDetailScroll(detailScroll, detail.length, geometry.detailHeight);
  const detailLines = detail.slice(clampedDetailScroll, clampedDetailScroll + geometry.detailHeight);
  lines.push(...splitPanes({ list: listLines, detail: detailLines, geometry, focus, theme }));

  return {
    lines,
    layout: buildToolsPageLayout(geometry, rows),
    listScroll: clampedListScroll,
    detailScroll: clampedDetailScroll,
  };
}

export function renderSubagentsPage({
  subagents,
  selection,
  scroll,
  width,
  height,
  theme,
}: SubagentsPageOptions): SubagentsPageResult {
  const lines = [pageTitle(SUBAGENTS_PAGE_TEXT.title, theme)];
  if (subagents.length === 0) {
    lines.push(theme.fg(THEME_DIM, SUBAGENTS_PAGE_TEXT.empty));
    return { lines, selection, scroll };
  }

  const clampedSelection = clampSubagentSelection(subagents, selection);
  const selectedIndex = subagents.findIndex((row) => isSubagentSelected(row, clampedSelection));
  const availableRows = Math.max(1, height - SUBAGENT_PAGE_HEADER_ROWS);
  const clampedScroll = computeListScroll({
    previous: scroll,
    length: subagents.length,
    height: availableRows,
    selected: selectedIndex,
  });

  lines.push(
    ...renderSubagentList({
      rows: subagents,
      width,
      height: availableRows,
      scroll: clampedScroll,
      selection: clampedSelection,
      theme,
    }),
  );
  return { lines, selection: clampedSelection, scroll: clampedScroll };
}
