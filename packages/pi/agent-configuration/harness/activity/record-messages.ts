import { formatTokens } from "../values/format-measures.ts";
import { DOT_SEPARATOR } from "../values/text-lines.ts";
import { activityStore } from "./activity-store.ts";
import { countMessageEntries, readUserMessageText } from "./parsing/assistant-content.ts";
import type { SubagentUsage, ToolActivityUsage } from "./parsing/subagent-metadata.ts";
import {
  API_ERROR_ACTIVITY_NAME,
  type AssistantActivitySnapshot,
  MESSAGE_ACTIVITY_NAME,
  NO_TOOL_RESULT_FIELDS,
  REPLY_ACTIVITY_NAME,
  THINKING_ACTIVITY_NAME,
  TOKENS_ACTIVITY_NAME,
  UPDATE_ACTIVITY_NAME,
  WARNING_ACTIVITY_NAME,
} from "./tool-activity.ts";

interface RecordAssistantTurnInput {
  readonly idSuffix: string;
  readonly snapshot: AssistantActivitySnapshot;
  readonly usage: ToolActivityUsage;
  readonly hasApiError: boolean;
  readonly cwd: string;
  readonly startedAt: number;
  readonly endedAt: number;
}

interface RecordNoticeInput {
  readonly id: string;
  readonly message: string;
  readonly cwd: string;
  readonly occurredAt: number;
}

interface RecordTextEntryInput {
  readonly id: string;
  readonly text: string;
  readonly cwd: string;
  readonly startedAt: number;
}

interface RecordTurnPartInput {
  readonly id: string;
  readonly cwd: string;
  readonly startedAt: number;
  readonly endedAt: number;
}

interface RecordUserMessageInput {
  readonly id: string;
  readonly content: unknown;
  readonly cwd: string;
  readonly startedAt: number;
}

export function recordApiError(input: RecordNoticeInput): void {
  const { id, message, cwd, occurredAt } = input;
  activityStore.begin({ id, toolName: API_ERROR_ACTIVITY_NAME, args: {}, cwd, startedAt: occurredAt });
  activityStore.finish(id, { ...NO_TOOL_RESULT_FIELDS, text: message, status: "error", endedAt: occurredAt });
}

function recordReply(input: RecordTurnPartInput, text: string): void {
  const { id, cwd, startedAt, endedAt } = input;
  activityStore.begin({ id, toolName: REPLY_ACTIVITY_NAME, args: {}, cwd, startedAt });
  activityStore.finish(id, { ...NO_TOOL_RESULT_FIELDS, text, status: "success", endedAt });
}

function turnUsageLabel(usage: SubagentUsage): string {
  return [
    `in ${formatTokens(usage.inputTokens)}`,
    `out ${formatTokens(usage.outputTokens)}`,
    `cache read ${formatTokens(usage.cacheReadTokens)}`,
    `cache write ${formatTokens(usage.cacheWriteTokens)}`,
  ].join(DOT_SEPARATOR);
}

export function recordTokens(input: RecordTurnPartInput, usage: SubagentUsage): void {
  const { id, cwd, startedAt, endedAt } = input;
  activityStore.begin({ id, toolName: TOKENS_ACTIVITY_NAME, args: {}, cwd, startedAt });
  activityStore.finish(id, {
    ...NO_TOOL_RESULT_FIELDS,
    usage: { usageState: "reported", usage },
    text: turnUsageLabel(usage),
    status: "success",
    endedAt,
  });
}

export function recordAssistantTurn(input: RecordAssistantTurnInput): void {
  const { idSuffix, snapshot, usage, hasApiError, cwd, startedAt, endedAt } = input;
  const isFinalReply = !snapshot.hasToolCall && !hasApiError && snapshot.response.trim() !== "";

  if (isFinalReply) recordReply({ id: `reply-${idSuffix}`, cwd, startedAt, endedAt }, snapshot.response);
  if (usage.usageState === "reported") recordTokens({ id: `tokens-${idSuffix}`, cwd, startedAt, endedAt }, usage.usage);
}

export function recordThinking(input: RecordTextEntryInput): void {
  const { id, text, cwd, startedAt } = input;
  if (!text) return;
  activityStore.begin({ id, toolName: THINKING_ACTIVITY_NAME, args: {}, cwd, startedAt });
  activityStore.update(id, { ...NO_TOOL_RESULT_FIELDS, text, status: { state: "absent" } });
}

export function recordUpdate(input: RecordTextEntryInput): void {
  const { id, text, cwd, startedAt } = input;
  if (!text.trim()) return;
  activityStore.begin({ id, toolName: UPDATE_ACTIVITY_NAME, args: {}, cwd, startedAt });
  activityStore.update(id, { ...NO_TOOL_RESULT_FIELDS, text, status: { state: "absent" } });
}

export function recordUserMessage(input: RecordUserMessageInput): void {
  const { id, content, cwd, startedAt } = input;
  const messageNumber = countMessageEntries() + 1;
  activityStore.begin({ id, toolName: MESSAGE_ACTIVITY_NAME, args: { number: messageNumber }, cwd, startedAt });
  activityStore.finish(id, {
    ...NO_TOOL_RESULT_FIELDS,
    text: readUserMessageText(content),
    status: "success",
    endedAt: startedAt,
  });
}

export function recordWarning(input: RecordNoticeInput): void {
  const { id, message, cwd, occurredAt } = input;
  activityStore.begin({ id, toolName: WARNING_ACTIVITY_NAME, args: {}, cwd, startedAt: occurredAt });
  activityStore.finish(id, { ...NO_TOOL_RESULT_FIELDS, text: message, status: "error", endedAt: occurredAt });
}
