import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import type { Component } from "@earendil-works/pi-tui";
import type { SubToolActivity } from "../../activity/parsing/subagent-metadata.ts";
import { readToolActivity, type ToolActivityLookup } from "../../activity/tool-activity.ts";
import { THEME_ACCENT, THEME_MUTED, THEME_TEXT } from "../../split-view/split-view-frame.ts";
import { FAILED_LABEL, PRESENTATION_RUNNING_LABEL } from "../../tool-rendering/result-details.ts";
import { ToolBox } from "../../tool-rendering/tool-box.ts";
import { MILLISECONDS_PER_SECOND } from "../../values/format-measures.ts";
import { oneLine } from "../../values/text-lines.ts";
import { toValueState, type ValueState } from "../../values/value-state.ts";
import type { TaskProgress, TaskProgressLookup, TaskStatus } from "../tasks/task-progress.ts";
import { COMPLETED_TASK_LABEL, STARTING_TASK_LABEL } from "../tasks/track-task-progress.ts";

const CARD_TOOL_TARGET_FIELDS = ["path", "command", "pattern", "query", "file", "prompt"] as const;
const CARD_TITLE_FALLBACK = "Preparing task";
const CARD_NO_TOOL_CALLS_LABEL = "No tool calls";
const CARD_DONE_LABEL = "Done";
const CARD_CANCELLED_LABEL = "Cancelled";
const CARD_TIME_LABEL = "Time:";
const CARD_BOX_TITLE = "SUBAGENT";

export interface SubagentCardTheme {
  readonly fg: Theme["fg"];
  readonly bold: Theme["bold"];
}

interface RenderSubagentCardInput {
  readonly theme: SubagentCardTheme;
  readonly toolCallId: string;
  readonly title: string;
  readonly progressLookup: TaskProgressLookup;
  readonly lastComponent: ValueState<Component>;
}

function reusableBox(theme: SubagentCardTheme, lastComponent: ValueState<Component>): ToolBox {
  if (lastComponent.state === "present" && lastComponent.value instanceof ToolBox) return lastComponent.value;

  return new ToolBox(theme, "", [], THEME_ACCENT, false);
}

function resolveCardProgress(
  progressLookup: TaskProgressLookup,
  activityLookup: ToolActivityLookup,
): ValueState<TaskProgress> {
  if (progressLookup.found) return { state: "present", value: progressLookup.progress };
  if (activityLookup.found) return activityLookup.entry.details;

  return { state: "absent" };
}

function resolveCardStatus(current: ValueState<TaskProgress>, activityLookup: ToolActivityLookup): TaskStatus {
  if (current.state === "present") return current.value.status;
  if (activityLookup.found) return activityLookup.entry.status;

  return "running";
}

function progressTitle(current: ValueState<TaskProgress>): ValueState<string> {
  if (current.state === "absent") return { state: "absent" };

  return { state: "present", value: current.value.title };
}

function recordedTitle(activityLookup: ToolActivityLookup): ValueState<string> {
  if (!activityLookup.found) return { state: "absent" };

  const candidate = activityLookup.entry.args.title;
  return typeof candidate === "string" ? { state: "present", value: candidate } : { state: "absent" };
}

function resolveCardTitle(
  current: ValueState<TaskProgress>,
  title: string,
  activityLookup: ToolActivityLookup,
): string {
  const candidates: readonly ValueState<string>[] = [
    progressTitle(current),
    { state: "present", value: title },
    recordedTitle(activityLookup),
  ];

  for (const candidate of candidates) {
    if (candidate.state === "present" && candidate.value.trim().length > 0) return candidate.value;
  }

  return CARD_TITLE_FALLBACK;
}

function resolveCardCalls(
  progressLookup: TaskProgressLookup,
  activityLookup: ToolActivityLookup,
): readonly SubToolActivity[] {
  if (progressLookup.found) return progressLookup.progress.activity;
  if (activityLookup.found) return activityLookup.entry.sub;

  return [];
}

function toolTarget(call: SubToolActivity): string {
  for (const key of CARD_TOOL_TARGET_FIELDS) {
    const targetValue = call.args[key];
    if (typeof targetValue === "string" && targetValue.trim()) return oneLine(targetValue);
  }

  return "";
}

function toolStatusColor(status: SubToolActivity["status"]): ThemeColor {
  if (status === "running") return "warning";
  if (status === "error") return "error";

  return "success";
}

function toolStatusLabel(status: SubToolActivity["status"]): string {
  if (status === "running") return PRESENTATION_RUNNING_LABEL;
  if (status === "error") return FAILED_LABEL;

  return CARD_DONE_LABEL;
}

function duration(startedAt: number, endedAt: number): string {
  const elapsed = Math.max(0, endedAt - startedAt);
  if (elapsed < MILLISECONDS_PER_SECOND) return `${elapsed} ms`;

  const seconds = (elapsed / MILLISECONDS_PER_SECOND).toFixed(1);
  return `${seconds} s`;
}

function renderCallLines(theme: SubagentCardTheme, call: SubToolActivity, taskStatus: TaskStatus): string[] {
  const target = toolTarget(call);
  const toolName = call.toolName.toUpperCase();
  const toolLabel = target ? `${toolName} ${target}` : toolName;
  const shownStatus = taskStatus === "running" ? "running" : call.status;
  const lines = [theme.fg(THEME_TEXT, toolLabel), theme.fg(toolStatusColor(shownStatus), toolStatusLabel(shownStatus))];

  if (call.endedAt.state === "present") {
    lines.push(theme.fg(THEME_MUTED, `${CARD_TIME_LABEL} ${duration(call.startedAt, call.endedAt.value)}`));
  }

  return lines;
}

function renderIdleLines(theme: SubagentCardTheme, status: TaskStatus): string[] {
  const startLabel = status === "running" ? STARTING_TASK_LABEL : CARD_NO_TOOL_CALLS_LABEL;
  return [theme.fg(THEME_MUTED, startLabel)];
}

function finalStatusLabel(status: TaskStatus): string {
  if (status === "success") return COMPLETED_TASK_LABEL;
  if (status === "cancelled") return CARD_CANCELLED_LABEL;

  return FAILED_LABEL;
}

function renderFinalStatusLine(theme: SubagentCardTheme, status: TaskStatus): string {
  return theme.fg(status === "success" ? "success" : "error", finalStatusLabel(status));
}

function readRunningCallStart(calls: readonly SubToolActivity[]): ValueState<number> {
  const runningCall = calls.findLast((toolCall) => toolCall.status === "running");
  if (runningCall === undefined) return { state: "absent" };

  return { state: "present", value: runningCall.startedAt };
}

export function renderSubagentCard(input: RenderSubagentCardInput): Component {
  const { theme, toolCallId, title, progressLookup, lastComponent } = input;
  const activityLookup = readToolActivity({ state: "present", value: toolCallId });
  const current = resolveCardProgress(progressLookup, activityLookup);
  const status = resolveCardStatus(current, activityLookup);
  const label = resolveCardTitle(current, title, activityLookup);
  const calls = resolveCardCalls(progressLookup, activityLookup);
  const call = calls.findLast((toolCall) => toolCall.status === "running") ?? calls.at(-1);
  const activity = call ? renderCallLines(theme, call, status) : renderIdleLines(theme, status);
  const lines = [theme.fg(THEME_TEXT, oneLine(label)), ...activity];

  if (status !== "running") {
    lines.push(renderFinalStatusLine(theme, status));
  }

  const box = reusableBox(theme, lastComponent);
  const boxTitle = theme.fg("toolTitle", theme.bold(CARD_BOX_TITLE));
  const titleLine = status === "running" ? `${theme.fg(THEME_ACCENT, "/")} ${boxTitle}` : boxTitle;
  const color = status === "error" ? "error" : THEME_ACCENT;

  box.setContent({
    title: titleLine,
    lines,
    toolCall: toValueState(toolCallId),
    color,
    elapsedStartedAt: readRunningCallStart(calls),
  });
  return box;
}
