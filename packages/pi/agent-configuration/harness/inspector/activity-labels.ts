import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import type { SubagentModel, SubagentUsage, ToolActivityUsage } from "../activity/parsing/subagent-metadata.ts";
import {
  type ActivityStatus,
  type AgentActivityPhase,
  API_ERROR_ACTIVITY_NAME,
  MESSAGE_ACTIVITY_NAME,
  REPLY_ACTIVITY_NAME,
  THINKING_ACTIVITY_NAME,
  TOKENS_ACTIVITY_NAME,
  type ToolActivity,
  UPDATE_ACTIVITY_NAME,
  WARNING_ACTIVITY_NAME,
} from "../activity/tool-activity.ts";
import { THEME_MUTED } from "../split-view/split-view-frame.ts";
import { TASK_TOOL_NAME } from "../subagents/roles/task-roles.ts";
import type { TaskStatus } from "../subagents/tasks/task-progress.ts";
import { harnessToolTarget } from "../tool-rendering/result-presentation.ts";
import { isHarnessTool } from "../tools/harness-tools.ts";
import { DECIMAL_PERCENT_LIMIT, formatTokens } from "../values/format-measures.ts";
import { DOT_SEPARATOR } from "../values/text-lines.ts";
import type { ValueState } from "../values/value-state.ts";
import type { PseudoEntryTool } from "./detail/build-detail.ts";
import { EMPTY_VALUE_LABEL, formatValue, NO_MODEL_LABEL } from "./detail/detail-content.ts";
import type { InspectorRow } from "./lists/inspector-rows.ts";

const PSEUDO_ENTRY_TOOLS: ReadonlySet<string> = new Set<PseudoEntryTool>([
  MESSAGE_ACTIVITY_NAME,
  UPDATE_ACTIVITY_NAME,
  REPLY_ACTIVITY_NAME,
  THINKING_ACTIVITY_NAME,
  TOKENS_ACTIVITY_NAME,
]);

const NOTICE_ENTRY_TOOLS: ReadonlySet<string> = new Set([WARNING_ACTIVITY_NAME, API_ERROR_ACTIVITY_NAME]);
const ONE_SENTENCE_MAX_LENGTH = 160;

export const SUBAGENT_STATUS_TEXT: Readonly<
  Record<TaskStatus, { readonly label: string; readonly color: ThemeColor }>
> = {
  running: { label: "running", color: "warning" },
  success: { label: "done", color: "success" },
  error: { label: "failed", color: "error" },
  cancelled: { label: "cancelled", color: THEME_MUTED },
};

export function isPseudoEntryTool(tool: string): tool is PseudoEntryTool {
  return PSEUDO_ENTRY_TOOLS.has(tool);
}

export function isToolCallEntry(tool: string): boolean {
  return !isPseudoEntryTool(tool) && !NOTICE_ENTRY_TOOLS.has(tool);
}

export function countToolCalls(entries: readonly ToolActivity[]): number {
  return entries.filter((entry) => isToolCallEntry(entry.toolName)).length;
}

export function isAgentWorking(phase: AgentActivityPhase): boolean {
  return phase === "thinking" || phase === "working" || phase === "responding";
}

export function readEndedAt(row: InspectorRow): ValueState<number> {
  if (row.level === "entry") return row.entry.endedAt;
  return row.sub.endedAt.state === "present" ? row.sub.endedAt : row.entry.endedAt;
}

export function readSubagentElapsed(entry: ToolActivity): number {
  const endTime = entry.endedAt.state === "present" ? entry.endedAt.value : Date.now();
  return Math.max(0, endTime - entry.startedAt);
}

export function readSubagentStatus(entry: ToolActivity): TaskStatus {
  if (entry.status === "running") return "running";
  if (entry.details.state === "absent" || entry.details.value.status === "running") return entry.status;
  return entry.details.value.status;
}

function readContextLimit(model: ValueState<SubagentModel>): ValueState<number> {
  if (model.state === "absent" || model.value.contextWindow.state === "absent") return { state: "absent" };
  const contextWindow = model.value.contextWindow.value;
  return contextWindow > 0 ? { state: "present", value: contextWindow } : { state: "absent" };
}

function contextLimitLabel(model: ValueState<SubagentModel>): string {
  const limit = readContextLimit(model);
  return limit.state === "present" ? `/${formatTokens(limit.value)}` : "";
}

function contextPercentLabel(tokens: ValueState<number>, model: ValueState<SubagentModel>): string {
  const limit = readContextLimit(model);
  if (tokens.state === "absent" || limit.state === "absent") {
    return "";
  }
  const percent = (tokens.value / limit.value) * 100;
  return ` (${percent < DECIMAL_PERCENT_LIMIT ? percent.toFixed(1) : Math.round(percent)}%)`;
}

function readUsageContextTokens(usage: ToolActivityUsage): ValueState<number> {
  return usage.usageState === "reported" ? usage.usage.contextTokens : { state: "absent" };
}

export function contextUsageLabel(usage: ToolActivityUsage, model: ValueState<SubagentModel>): string {
  const used = readUsageContextTokens(usage);
  const limit = readContextLimit(model);
  const usedLabel = used.state === "present" ? formatTokens(used.value) : EMPTY_VALUE_LABEL;
  const limitLabel = limit.state === "present" ? formatTokens(limit.value) : EMPTY_VALUE_LABEL;
  return `${usedLabel}/${limitLabel}${contextPercentLabel(used, model)}`;
}

function readPeakTokens(usage: SubagentUsage): ValueState<number> {
  return usage.maxContextTokens.state === "present" ? usage.maxContextTokens : usage.contextTokens;
}

export function spentTokensLabel(usage: ToolActivityUsage): string {
  return usage.usageState === "reported" ? formatTokens(usage.usage.totalTokens) : EMPTY_VALUE_LABEL;
}

export function turnUsageLabel(usage: SubagentUsage): string {
  return [
    `in ${formatTokens(usage.inputTokens)}`,
    `out ${formatTokens(usage.outputTokens)}`,
    `cache read ${formatTokens(usage.cacheReadTokens)}`,
    `cache write ${formatTokens(usage.cacheWriteTokens)}`,
  ].join(DOT_SEPARATOR);
}

export function usageLabel(usage: ToolActivityUsage, model: ValueState<SubagentModel>): string {
  if (usage.usageState === "unreported") return `spent ${EMPTY_VALUE_LABEL}  max ctx ${EMPTY_VALUE_LABEL}`;
  const peak = readPeakTokens(usage.usage);
  const peakLabel = peak.state === "present" ? formatTokens(peak.value) : EMPTY_VALUE_LABEL;
  return `spent ${formatTokens(usage.usage.totalTokens)}  max ctx ${peakLabel}${contextLimitLabel(model)}${contextPercentLabel(peak, model)}`;
}

export function modelLabel(model: ValueState<SubagentModel>): string {
  if (model.state === "absent") return NO_MODEL_LABEL;
  const { provider, id, name } = model.value;
  const qualified = `${provider}/${id}`;
  if (name.state === "absent" || name.value === "" || name.value === id) return qualified;
  return `${name.value} (${qualified})`;
}

export function modelShortLabel(model: ValueState<SubagentModel>): string {
  if (model.state === "absent") return NO_MODEL_LABEL;
  if (model.value.name.state === "absent") return model.value.id;
  return model.value.name.value;
}

function oneSentence(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  const end = /[.!?](?:\s|$)/.exec(normalized);
  return normalized.slice(0, Math.min(end ? end.index + 1 : normalized.length, ONE_SENTENCE_MAX_LENGTH));
}

export function statusColor(status: ActivityStatus): ThemeColor {
  switch (status) {
    case "running":
      return "warning";
    case "error":
      return "error";
    case "success":
      return "success";
    default:
      return status satisfies never;
  }
}

export function statusGlyph(status: ActivityStatus, theme: Pick<Theme, "fg">): string {
  switch (status) {
    case "running":
      return theme.fg("warning", "\u25cf");
    case "error":
      return theme.fg("error", "\u2717");
    case "success":
      return theme.fg("success", "\u2713");
    default:
      return status satisfies never;
  }
}

export function toolTargetLabel(tool: string, args: Record<string, unknown>, text: string): string {
  if (tool === TASK_TOOL_NAME && typeof args.title === "string") return args.title;
  if (isHarnessTool(tool)) return harnessToolTarget(tool, args);
  if (isPseudoEntryTool(tool)) return oneSentence(text);

  return oneSentence(formatValue(args));
}
