import type { ThemeColor } from "@earendil-works/pi-coding-agent";
import { type ActivityStatus, MESSAGE_ACTIVITY_NAME, type ToolActivity } from "../../activity/tool-activity.ts";
import { THEME_ACCENT, THEME_MUTED } from "../../split-view/split-view-frame.ts";
import { TASK_TOOL_NAME } from "../../subagents/roles/task-roles.ts";
import { harnessToolTarget, TOOL_COLORS, toolLabel } from "../../tool-rendering/result-presentation.ts";
import { renderBox } from "../../tool-rendering/tool-box.ts";
import { isHarnessTool } from "../../tools/harness-tools.ts";
import { formatDuration, formatTime } from "../../values/format-measures.ts";
import type { ValueState } from "../../values/value-state.ts";
import { isPseudoEntryTool, statusColor } from "../activity-labels.ts";
import { LINE_BREAK_PATTERN, readArgumentText } from "./detail-content.ts";

export const DEFAULT_ARTIFACT: DetailArtifact = { kind: "tool-result" };
export const BLANK_DETAIL_LINE: DetailLine = { text: "", color: "plain", bold: false };
const USER_MESSAGE_HEADING = "USER MESSAGE ";
const RUNNING_LABEL = "  running";

interface BoxedDetailLinesOptions {
  readonly title: string;
  readonly text: string;
  readonly color: ThemeColor;
  readonly width: number;
}

export type DetailArtifact = { readonly kind: "loaded"; readonly text: string } | { readonly kind: "tool-result" };

interface DetailHeadingOptions {
  readonly tool: string;
  readonly args: Record<string, unknown>;
  readonly status: ActivityStatus;
  readonly startedAt: number;
}

type DetailColor = ThemeColor | "plain";

export interface DetailLine {
  readonly text: string;
  readonly color: DetailColor;
  readonly bold: boolean;
}

interface DetailTargetOptions {
  readonly tool: string;
  readonly args: Record<string, unknown>;
  readonly isChildCall: boolean;
  readonly color: ThemeColor;
}

export function artifactNoticeLines(entry: ToolActivity, artifact: DetailArtifact): DetailLine[] {
  if (!entry.artifactPath.found) return [];
  const artifactAction = artifact.kind === "loaded" ? "open" : "press a";
  return [
    { text: `artifact ${artifactAction}  ${entry.artifactPath.path}`, color: THEME_MUTED, bold: false },
    BLANK_DETAIL_LINE,
  ];
}

export function boxedDetailLines({ title, text, color, width }: BoxedDetailLinesOptions): DetailLine[] {
  const textLines = text.split(LINE_BREAK_PATTERN);
  return renderBox(title, textLines, width).map((line) => ({ text: line, color, bold: false }));
}

export function detailColor(tool: string): ThemeColor {
  if (isHarnessTool(tool)) return TOOL_COLORS[tool];
  return isPseudoEntryTool(tool) ? THEME_ACCENT : THEME_MUTED;
}

export function detailHeading({ tool, args, status, startedAt }: DetailHeadingOptions): DetailLine {
  if (tool === MESSAGE_ACTIVITY_NAME) {
    const number = readArgumentText(args, "number");
    const heading = number.state === "present" ? `${USER_MESSAGE_HEADING}${number.value}` : USER_MESSAGE_HEADING;
    return { text: `${heading}  ${formatTime(startedAt)}`, color: THEME_ACCENT, bold: true };
  }
  const text = `${toolLabel(tool)}  ${status.toUpperCase()}  ${formatTime(startedAt)}`;
  return { text, color: statusColor(status), bold: true };
}

export function detailTargetLines({ tool, args, isChildCall, color }: DetailTargetOptions): DetailLine[] {
  if (tool === TASK_TOOL_NAME && !isChildCall) return [];
  const target = isHarnessTool(tool) ? harnessToolTarget(tool, args) : tool;
  return [{ text: target, color, bold: true }];
}

export function detailTimingLabel(startedAt: number, endedAt: ValueState<number>): string {
  const endTime = endedAt.state === "present" ? endedAt.value : Date.now();
  const elapsed = formatDuration(Math.max(0, endTime - startedAt));
  const runningLabel = endedAt.state === "absent" ? RUNNING_LABEL : "";
  return `${formatTime(startedAt)}  ${elapsed}${runningLabel}`;
}
