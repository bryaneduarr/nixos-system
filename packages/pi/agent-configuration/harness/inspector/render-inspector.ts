import type { Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { activityStore } from "../activity/activity-store.ts";
import type { ToolActivity } from "../activity/tool-activity.ts";
import { footerLinks, frameModal, THEME_ACCENT, THEME_MUTED, viewHeader } from "../split-view/split-view-frame.ts";
import { readSplitViewGeometry, type SplitViewFocus } from "../split-view/split-view-layout.ts";
import { plural } from "../values/format-measures.ts";
import { countToolCalls, isAgentWorking } from "./activity-labels.ts";
import type { DetailArtifact } from "./detail/detail-lines.ts";
import { type InspectorLayoutState, renderSubagentsPage, renderToolsPage } from "./lists/inspector-pages.ts";
import type { InspectorRow } from "./lists/inspector-rows.ts";
import type { SubagentSelection } from "./lists/subagent-table.ts";
import type { InspectorPage } from "./navigation/inspector-navigation.ts";

const IDLE_PROMPT = "Initialize with a task to visualize tools.";

export const FOOTER_LINKS: readonly InspectorFooterLink[] = [
  { page: "tools", key: "1", name: "Tools" },
  { page: "subagents", key: "2", name: "Subagents" },
  { page: "history", key: "3", name: "History" },
];

interface ActivityHeaderOptions {
  readonly theme: Theme;
  readonly width: number;
  readonly totalCalls: number;
  readonly active: boolean;
}

interface InspectorFooterLink {
  readonly page: InspectorPage;
  readonly key: string;
  readonly name: string;
}

interface InspectorFooterOptions {
  readonly page: InspectorPage;
  readonly status: string;
  readonly width: number;
  readonly theme: Theme;
}

interface InspectorViewResult {
  readonly lines: readonly string[];
  readonly layout: InspectorLayoutState;
  readonly footerY: number;
  readonly detailViewportHeight: number;
  readonly subagentSelection: SubagentSelection;
  readonly subagentScroll: number;
  readonly listScroll: number;
  readonly detailScroll: number;
}

interface InspectorViewState {
  readonly width: number;
  readonly terminalRows: number;
  readonly theme: Theme;
  readonly page: InspectorPage;
  readonly focus: SplitViewFocus;
  readonly status: string;
  readonly rows: readonly InspectorRow[];
  readonly selected: number;
  readonly expandedTasks: ReadonlySet<string>;
  readonly artifact: DetailArtifact;
  readonly subagents: readonly ToolActivity[];
  readonly subagentSelection: SubagentSelection;
  readonly subagentScroll: number;
  readonly listScroll: number;
  readonly detailScroll: number;
}

function activityHeader({ theme, width, totalCalls, active }: ActivityHeaderOptions): string[] {
  const activityGlyph = active ? "\u25cf" : "\u25cb";
  const activityColor = active ? THEME_ACCENT : THEME_MUTED;
  const indicator = theme.fg(activityColor, activityGlyph);
  return viewHeader(`${indicator} ${theme.fg(THEME_MUTED, plural(totalCalls, "call"))}`, width, theme);
}

function idlePrompt(width: number, theme: Theme): string[] {
  const padding = Math.max(0, Math.floor((width - visibleWidth(IDLE_PROMPT)) / 2));
  const centeredPrompt = `${" ".repeat(padding)}${IDLE_PROMPT}`;

  return ["", theme.fg(THEME_MUTED, centeredPrompt), ""];
}

function inspectorFooter({ page, status, width, theme }: InspectorFooterOptions): string {
  const activePage = page === "subagent" ? "subagents" : page;
  const links = FOOTER_LINKS.map((link) => ({ key: link.key, name: link.name, active: link.page === activePage }));
  return footerLinks({ links, status, width, theme });
}

export function renderInspector(state: InspectorViewState): InspectorViewResult {
  const { width, theme, page, focus, rows } = state;
  const geometry = readSplitViewGeometry(width, state.terminalRows);
  const activityEntries = activityStore.all();
  const phase = activityStore.currentAgent().phase;
  const lines = activityHeader({
    theme,
    width: geometry.contentWidth,
    totalCalls: countToolCalls(activityEntries),
    active: isAgentWorking(phase),
  });

  let layout: InspectorLayoutState = { kind: "none" };
  let { detailScroll, subagentScroll, subagentSelection, listScroll } = state;

  const isIdleWithoutActivity = activityEntries.length === 0 && phase === "idle";
  if (isIdleWithoutActivity) {
    lines.push(...idlePrompt(geometry.contentWidth, theme));
  } else if (page === "subagents") {
    const subagentsPage = renderSubagentsPage({
      subagents: state.subagents,
      selection: subagentSelection,
      scroll: subagentScroll,
      width: geometry.contentWidth,
      height: geometry.height,
      theme,
    });
    lines.push(...subagentsPage.lines);
    subagentSelection = subagentsPage.selection;
    subagentScroll = subagentsPage.scroll;
  } else {
    const toolsPage = renderToolsPage({
      page,
      focus,
      rows,
      selected: state.selected,
      expandedTasks: state.expandedTasks,
      artifact: state.artifact,
      listScroll,
      detailScroll,
      geometry,
      theme,
    });
    lines.push(...toolsPage.lines);
    layout = toolsPage.layout;
    listScroll = toolsPage.listScroll;
    detailScroll = toolsPage.detailScroll;
  }

  const footerY = lines.length + 1;
  lines.push(inspectorFooter({ page, status: state.status, width: geometry.contentWidth, theme }));

  return {
    lines: frameModal(lines, width, theme),
    layout,
    footerY,
    detailViewportHeight: geometry.detailHeight,
    subagentSelection,
    subagentScroll,
    listScroll,
    detailScroll,
  };
}
