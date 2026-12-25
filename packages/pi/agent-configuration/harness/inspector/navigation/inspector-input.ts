import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { copyToClipboard } from "@earendil-works/pi-coding-agent";
import type { ToolActivity } from "../../activity/tool-activity.ts";
import { bodyHeight, type SplitViewFocus } from "../../split-view/split-view-layout.ts";
import { buildDetail } from "../detail/build-detail.ts";
import { DEFAULT_ARTIFACT } from "../detail/detail-lines.ts";
import type { InspectorLayoutState } from "../lists/inspector-pages.ts";
import { rowKey } from "../lists/inspector-rows.ts";
import { readSubagentToOpen } from "../lists/subagent-table.ts";
import { type InspectorNavigation, type InspectorPage, PAGE_STEP_CHROME_ROWS } from "./inspector-navigation.ts";

interface InspectorInputContext {
  readonly navigation: InspectorNavigation;
  readonly footerY: number;
  readonly layout: InspectorLayoutState;
  readonly terminalRows: () => number;
  readonly close: () => void;
  readonly requestRender: () => void;
  readonly setStatus: (message: string) => void;
  readonly copy: () => void;
  readonly toggleArtifact: () => void;
}

export interface InspectorInput {
  readonly page: InspectorPage;
  readonly focus: SplitViewFocus;
  readonly footerY: number;
  readonly layout: InspectorLayoutState;
  readonly subagentScroll: number;
  readonly listScroll: number;
  close(): void;
  switchPage(page: InspectorPage): void;
  switchFocus(): void;
  focusDetail(): void;
  openSubagent(): void;
  collapse(direction: "left" | "right"): boolean;
  copy(): void;
  toggleArtifact(): void;
  pageSize(): number;
  step(delta: number): void;
  jump(where: "start" | "end"): void;
  subagentEntries(): ToolActivity[];
  selectSubagent(id: string): void;
  select(id: string): void;
}

export function createInspectorInput(context: InspectorInputContext): InspectorInput {
  const { navigation } = context;
  return {
    page: navigation.page,
    focus: navigation.focus,
    footerY: context.footerY,
    layout: context.layout,
    subagentScroll: navigation.subagentScroll,
    listScroll: navigation.listScroll,
    close: context.close,
    switchPage: (page) => {
      navigation.page = page;
      navigation.focus = "list";
      navigation.detailScroll = 0;
      navigation.artifact = DEFAULT_ARTIFACT;
      context.setStatus("");
    },
    switchFocus: () => {
      navigation.focus = navigation.focus === "list" ? "detail" : "list";
      context.requestRender();
    },
    focusDetail: () => {
      navigation.focus = "detail";
      context.requestRender();
    },
    openSubagent: () => {
      const selection = readSubagentToOpen(navigation);
      if (selection.kind !== "selected") return;
      navigation.page = "subagent";
      navigation.subagentSelection = selection;
      navigation.openedSubagent = selection;
      navigation.selection = { kind: "row", id: selection.id };
      navigation.focus = "list";
      navigation.detailScroll = 0;
      navigation.artifact = DEFAULT_ARTIFACT;
      context.setStatus("");
    },
    collapse: (direction) => navigation.adjustSubagentCollapse(direction),
    copy: context.copy,
    toggleArtifact: context.toggleArtifact,
    pageSize: () => Math.max(1, bodyHeight(context.terminalRows()) - PAGE_STEP_CHROME_ROWS),
    step: (delta) => navigation.step(delta),
    jump: (where) => navigation.jump(where),
    subagentEntries: () => navigation.subagentEntries(),
    selectSubagent: (id) => {
      navigation.subagentSelection = { kind: "selected", id };
      context.requestRender();
    },
    select: (id) => navigation.select(id),
  };
}

export async function toggleArtifact(navigation: InspectorNavigation): Promise<string> {
  if (navigation.artifact.kind === "loaded") {
    navigation.artifact = DEFAULT_ARTIFACT;
    navigation.detailScroll = 0;
    return "showing tool result";
  }
  const lookup = navigation.currentRow();
  if (!lookup.found || !lookup.row.entry.artifactPath.found) return "no saved artifact for this call";

  const { page } = navigation;
  const openedRow = rowKey(lookup.row);
  const path = lookup.row.entry.artifactPath.path;
  try {
    const absolute = isAbsolute(path) ? path : resolve(lookup.row.entry.cwd, path);
    const content = await readFile(absolute, "utf8");
    const current = navigation.currentRow();
    const isStillSelected = navigation.page === page && current.found && rowKey(current.row) === openedRow;
    if (!isStillSelected) return "selection moved before the artifact loaded";
    navigation.artifact = { kind: "loaded", text: content };
    navigation.detailScroll = 0;
    return `loaded ${path} (${content.length} chars)`;
  } catch {
    return `could not read ${path}`;
  }
}

export async function copySelection(navigation: InspectorNavigation, width: number): Promise<string> {
  const lookup = navigation.currentRow();
  if (!lookup.found) return "nothing selected";

  const artifact = navigation.artifact;
  const text =
    artifact.kind === "loaded"
      ? artifact.text
      : buildDetail({ row: lookup.row, width, artifact })
          .map((line) => line.text)
          .join("\n");
  try {
    await copyToClipboard(text);
    return `copied ${text.length} chars`;
  } catch (error) {
    return `copy failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}
