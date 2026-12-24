import { getKeybindings, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { type SplitViewTheme, THEME_MUTED } from "../../split-view/split-view-frame.ts";
import { TASK_TOOL_NAME } from "../../subagents/roles/task-roles.ts";
import { harnessToolTarget, toolLabel } from "../../tool-rendering/result-presentation.ts";
import { isHarnessTool } from "../../tools/harness-tools.ts";
import { DOT_SEPARATOR, oneLine } from "../../values/text-lines.ts";
import { readMessageEntries, readThinkingTitles } from "../parsing/assistant-content.ts";
import { type ActivityStatus, type ToolActivity, UPDATE_ACTIVITY_NAME } from "../tool-activity.ts";

const SPINNER_FRAMES = ["/", "-", "\\", "|"] as const;
export const SPINNER_TICK_MS = 180;
export const LATEST_ACTIVITY_COLOR = "success";
const JUMP_TO_LATEST_KEYBINDING = "tui.altScreen.bottom";
export const DETAILS_LABEL = "Alt+I details";
const WORKING_LABEL = "Working";
const COMPLETED_LABEL = "Completed";
const JUMP_TO_LATEST_LABEL = "Jump to latest message";
const MIN_DIVIDER_WIDTH = 4;
export const FOOTER_RESERVED_WIDTH = 3;
const DIVIDER_FILL = "-";
export const HEADER_PREFIX = "- ";
export const TWO_LINE_HEADER_PREFIX = "\u250c ";
export const FOOTER_PREFIX = "\u2502 ";
export const FOOTER_END_PREFIX = "\u2514 ";
export const SUMMARY_SEPARATOR = " | ";

interface ActivityActionSummary {
  readonly status: ActivityStatus;
}

interface FormatDividerInput {
  readonly theme: Pick<SplitViewTheme, "fg">;
  readonly label: string;
  readonly width: number;
  readonly prefix: string;
}

interface ReadActivityMarkInput {
  readonly working: boolean;
  readonly expanded: boolean;
  readonly runningCount: number;
  readonly frame: number;
}

export interface SummaryHeaderParts {
  readonly width: number;
  readonly leading: string;
  readonly trailing: string;
  readonly activity: string;
  readonly twoLines: boolean;
}

export function formatDivider(input: FormatDividerInput): string {
  const { theme, label, width, prefix } = input;
  if (width < MIN_DIVIDER_WIDTH) {
    return truncateToWidth(DIVIDER_FILL, Math.max(1, width), "", true);
  }
  const suffix = " ";
  const labelWidth = Math.max(1, width - visibleWidth(prefix) - 1);
  const clippedLabel = truncateToWidth(label, labelWidth, "", true);
  const fillWidth = Math.max(0, width - visibleWidth(prefix) - visibleWidth(clippedLabel) - visibleWidth(suffix));
  return `${theme.fg(THEME_MUTED, prefix)}${clippedLabel}${theme.fg(THEME_MUTED, `${suffix}${DIVIDER_FILL.repeat(fillWidth)}`)}`;
}

export function readActionsForMessage(messageNumber: number): ActivityActionSummary[] {
  return readMessageEntries(messageNumber).flatMap((entry) => {
    const isTaskTool = entry.toolName === TASK_TOOL_NAME;
    if (!isTaskTool && !isHarnessTool(entry.toolName)) return [];
    return [{ status: entry.status }];
  });
}

export function readSpinnerFrame(frame: number): string {
  const [firstFrame] = SPINNER_FRAMES;
  const currentFrame = SPINNER_FRAMES[frame % SPINNER_FRAMES.length];
  return currentFrame === undefined ? firstFrame : currentFrame;
}

export function readActivityMark(input: ReadActivityMarkInput): string {
  const { working, expanded, runningCount, frame } = input;
  if (!working) return "done";
  const isShowingRunningTools = runningCount > 0 && expanded;
  if (isShowingRunningTools) return "\u00b7";
  return readSpinnerFrame(frame);
}

function capitalizeKeyParts(key: string): string {
  return key
    .split("+")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("+");
}

export function readJumpToLatestHint(): string {
  const shortcut = getKeybindings().getKeys(JUMP_TO_LATEST_KEYBINDING).map(capitalizeKeyParts).join("/");
  return shortcut === "" ? JUMP_TO_LATEST_LABEL : `${shortcut}${DOT_SEPARATOR}${JUMP_TO_LATEST_LABEL}`;
}

function readLatestUpdateText(entries: readonly ToolActivity[]): readonly string[] {
  return entries
    .filter((entry) => entry.toolName === UPDATE_ACTIVITY_NAME)
    .slice(-1)
    .map((entry) => oneLine(entry.text));
}

function readLatestToolTitle(entries: readonly ToolActivity[]): readonly string[] {
  for (const entry of entries.toReversed()) {
    if (isHarnessTool(entry.toolName))
      return [`${toolLabel(entry.toolName)} ${harnessToolTarget(entry.toolName, entry.args)}`];
  }
  return [];
}

export function readLatestActivityText(
  messageNumber: number,
  entries: readonly ToolActivity[],
  working: boolean,
): string {
  if (!working) return COMPLETED_LABEL;
  const candidates = [
    ...readThinkingTitles(messageNumber).slice(-1),
    ...readLatestUpdateText(entries),
    ...readLatestToolTitle(entries),
  ];
  const latest = candidates.find((text) => text !== "");
  return latest === undefined ? WORKING_LABEL : latest;
}

export function wrapFooterParts(parts: readonly string[], availableWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const part of parts) {
    const candidate = line ? `${line}${SUMMARY_SEPARATOR}${part}` : part;
    if (line && visibleWidth(candidate) > availableWidth) {
      lines.push(line);
      line = part;
    } else {
      line = candidate;
    }
  }
  lines.push(line);
  return lines;
}
