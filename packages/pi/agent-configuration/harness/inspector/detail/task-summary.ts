import type { SubToolActivity, ToolActivityUsage } from "../../activity/parsing/subagent-metadata.ts";
import type { ToolActivity } from "../../activity/tool-activity.ts";
import { THEME_ACCENT } from "../../split-view/split-view-frame.ts";
import { formatDuration, formatTime, formatTokens } from "../../values/format-measures.ts";
import {
  contextUsageLabel,
  modelLabel,
  readSubagentElapsed,
  readSubagentStatus,
  SUBAGENT_STATUS_TEXT,
} from "../activity-labels.ts";
import { EMPTY_VALUE_LABEL } from "./detail-content.ts";
import { BLANK_DETAIL_LINE, type DetailLine } from "./detail-lines.ts";

const NOT_REPORTED_TEXT = "The provider did not report token usage.";
const SUMMARY_LABEL_WIDTH = 11;
const LABEL_WIDTH = 12;

function summaryField(label: string, text: string): DetailLine {
  return { text: `${label.padEnd(SUMMARY_LABEL_WIDTH)}${text}`, color: THEME_ACCENT, bold: false };
}

function argumentText(entry: ToolActivity, key: string): string {
  const argument = entry.args[key];
  return typeof argument === "string" && argument.trim() ? argument : EMPTY_VALUE_LABEL;
}

function titleText(entry: ToolActivity): string {
  return entry.details.state === "present" ? entry.details.value.title : argumentText(entry, "title");
}

function roleText(entry: ToolActivity): string {
  return entry.details.state === "present" ? entry.details.value.role : argumentText(entry, "role");
}

function stepText(entry: ToolActivity): string {
  if (entry.details.state === "absent") return "";
  return `  ${entry.details.value.currentTask}`;
}

function toolCountText(calls: readonly SubToolActivity[]): string {
  const running = calls.filter((call) => call.status === "running").length;
  const failed = calls.filter((call) => call.status === "error").length;
  return `${calls.length} calls  ${running} running  ${failed} failed`;
}

function tokenText(usage: ToolActivityUsage): string {
  if (usage.usageState === "unreported") return `total ${EMPTY_VALUE_LABEL}`;
  const { totalTokens, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens } = usage.usage;
  return [
    `total ${formatTokens(totalTokens)}`,
    `input ${formatTokens(inputTokens)}`,
    `output ${formatTokens(outputTokens)}`,
    `cache read ${formatTokens(cacheReadTokens)}`,
    `cache write ${formatTokens(cacheWriteTokens)}`,
    `reasoning ${formatTokens(reasoningTokens)}`,
  ].join("  ");
}

function peakText(usage: ToolActivityUsage): string {
  if (usage.usageState === "unreported" || usage.usage.maxContextTokens.state === "absent") return "";
  return `  peak ${formatTokens(usage.usage.maxContextTokens.value)}`;
}

export function taskSummaryLines(entry: ToolActivity): DetailLine[] {
  const status = SUBAGENT_STATUS_TEXT[readSubagentStatus(entry)];
  const reasoning = entry.thinkingLevel.state === "present" ? entry.thinkingLevel.value : EMPTY_VALUE_LABEL;
  const elapsed = formatDuration(readSubagentElapsed(entry));

  return [
    { text: titleText(entry), color: THEME_ACCENT, bold: true },
    BLANK_DETAIL_LINE,
    summaryField("ROLE", roleText(entry)),
    { ...summaryField("STATUS", `${status.label}${stepText(entry)}`), color: status.color },
    summaryField("MODEL", modelLabel(entry.model)),
    summaryField("REASONING", reasoning),
    summaryField("TIME", `${elapsed}  started ${formatTime(entry.startedAt)}`),
    summaryField("TOOLS", toolCountText(entry.sub)),
    summaryField("TOKENS", tokenText(entry.usage)),
    summaryField("CONTEXT", `${contextUsageLabel(entry.usage, entry.model)}${peakText(entry.usage)}`),
    BLANK_DETAIL_LINE,
  ];
}

function detailLine(label: string, tokens: number, note = ""): string {
  return `${label.padEnd(LABEL_WIDTH)}${tokens.toLocaleString("en-US")}${note}`;
}

export function turnUsageDetail(usage: ToolActivityUsage): string {
  if (usage.usageState === "unreported") return NOT_REPORTED_TEXT;
  const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens, totalTokens } = usage.usage;
  return [
    detailLine("Input", inputTokens),
    detailLine("Output", outputTokens),
    detailLine("Cache read", cacheReadTokens),
    detailLine("Cache write", cacheWriteTokens),
    detailLine("Reasoning", reasoningTokens, " (included in output)"),
    detailLine("Total", totalTokens),
  ].join("\n");
}
