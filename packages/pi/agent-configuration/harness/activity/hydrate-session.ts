import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { taskResultFailed } from "../subagents/tasks/task-result.ts";
import { extractText } from "../tools/tool-result.ts";
import { isRecord } from "../values/value-state.ts";
import { activityStore } from "./activity-store.ts";
import { readApiError, readAssistantActivity } from "./parsing/assistant-content.ts";
import { readSubagentUsage } from "./parsing/subagent-metadata.ts";
import { readToolResultFields, readToolResultStatus } from "./parsing/tool-result-fields.ts";
import {
  recordApiError,
  recordAssistantTurn,
  recordThinking,
  recordUpdate,
  recordUserMessage,
} from "./record-messages.ts";
import { ACTIVITY_COMPLETION_ENTRY, activitySummaryState } from "./summary/summary-state.ts";
import { type AssistantActivitySnapshot, NO_TOOL_RESULT_FIELDS } from "./tool-activity.ts";

const INTERRUPTED_CALL_TEXT = "Pi stopped before this call finished.";

interface CompletionEntryData {
  readonly messageNumber: number;
  readonly completedAt: number;
}

interface HydrateAssistantInput {
  readonly entryId: string;
  readonly message: Readonly<Record<string, unknown>>;
  readonly cwd: string;
  readonly startedAt: number;
}

interface HydrateToolResultInput {
  readonly id: string;
  readonly message: Readonly<Record<string, unknown>>;
  readonly cwd: string;
  readonly startedAt: number;
}

function hydrateAssistantText(input: HydrateAssistantInput, snapshot: AssistantActivitySnapshot): void {
  const { entryId, cwd, startedAt } = input;
  const { thinking, thinkingRedacted, response, hasToolCall } = snapshot;
  recordThinking({ id: `thinking-${entryId}`, text: thinking, cwd, startedAt });
  if (hasToolCall && response.trim()) {
    const id = `update-${entryId}`;
    recordUpdate({ id, text: response, cwd, startedAt });
    activityStore.finish(id, { ...NO_TOOL_RESULT_FIELDS, text: response, status: "success", endedAt: startedAt });
  }
  if (thinking) {
    activityStore.finish(`thinking-${entryId}`, {
      ...NO_TOOL_RESULT_FIELDS,
      text: thinking,
      status: "success",
      endedAt: startedAt,
    });
  }
  activityStore.setPhase("idle");
  activityStore.setAssistantText({ thinking, thinkingRedacted, response, updatedAt: startedAt });
}

function hydrateToolCalls(content: readonly unknown[], cwd: string, startedAt: number): void {
  for (const part of content) {
    if (!isRecord(part) || part.type !== "toolCall") continue;
    if (typeof part.id !== "string" || typeof part.name !== "string") continue;
    activityStore.begin({
      id: part.id,
      toolName: part.name,
      args: isRecord(part.arguments) ? part.arguments : {},
      cwd,
      startedAt,
    });
  }
}

export function hydrateAssistantMessage(input: HydrateAssistantInput): void {
  const { entryId, message, cwd, startedAt } = input;
  const assistantActivity = readAssistantActivity(message);
  const apiError = readApiError(message);
  if (assistantActivity.found) {
    hydrateAssistantText(input, assistantActivity.snapshot);
    recordAssistantTurn({
      idSuffix: entryId,
      snapshot: assistantActivity.snapshot,
      usage: readSubagentUsage(message),
      hasApiError: apiError.state === "present",
      cwd,
      startedAt,
      endedAt: startedAt,
    });
  }
  if (Array.isArray(message.content)) {
    hydrateToolCalls(message.content, cwd, startedAt);
  }
  if (apiError.state === "present")
    recordApiError({ id: `api-error-${entryId}`, message: apiError.value, cwd, occurredAt: startedAt });
}

function parseTimestamp(timestamp: unknown): number {
  if (typeof timestamp !== "string") return Date.now();
  const parsed = Date.parse(timestamp);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

function hydrateToolResult(input: HydrateToolResultInput): void {
  const { id, message, cwd, startedAt } = input;
  const lookup = activityStore.lookup(id);
  const toolName =
    typeof message.toolName === "string" ? message.toolName : lookup.found ? lookup.entry.toolName : undefined;
  if (toolName === undefined) return;
  const text = extractText(Array.isArray(message.content) ? message.content : []);
  const status = readToolResultStatus({
    toolName,
    text,
    isError: message.isError === true,
    taskFailed: taskResultFailed(message.details),
  });
  activityStore.begin({
    id,
    toolName,
    args: lookup.found ? lookup.entry.args : {},
    cwd,
    startedAt: lookup.found ? lookup.entry.startedAt : startedAt,
  });
  activityStore.finish(id, { ...readToolResultFields(message.details), text, status, endedAt: startedAt });
}

function finishInterruptedCalls(): void {
  for (const entry of activityStore.all()) {
    if (entry.status !== "running") continue;
    activityStore.finish(entry.id, {
      ...NO_TOOL_RESULT_FIELDS,
      text: INTERRUPTED_CALL_TEXT,
      status: "error",
      endedAt: entry.startedAt,
    });
  }
}

export function hydrateFromSession(ctx: ExtensionContext): void {
  activityStore.clear();
  for (const entry of ctx.sessionManager.getBranch()) {
    if (entry.type !== "message" || !isRecord(entry.message)) continue;
    const startedAt = parseTimestamp(entry.timestamp);
    const message: Readonly<Record<string, unknown>> = entry.message;
    if (message.role === "user") {
      recordUserMessage({ id: `message-${entry.id}`, content: message.content, cwd: ctx.cwd, startedAt });
    } else if (message.role === "assistant" && Array.isArray(message.content)) {
      hydrateAssistantMessage({ entryId: entry.id, message, cwd: ctx.cwd, startedAt });
    } else if (message.role === "toolResult" && typeof message.toolCallId === "string") {
      hydrateToolResult({ id: message.toolCallId, message, cwd: ctx.cwd, startedAt });
    }
  }
  finishInterruptedCalls();
}

function isFinalAnswer(message: unknown): boolean {
  const assistantActivity = readAssistantActivity(message);
  if (!assistantActivity.found) return false;
  const hasResponseText = assistantActivity.snapshot.response.trim() !== "";
  return !assistantActivity.snapshot.hasToolCall && hasResponseText;
}

function isCompletionData(data: unknown): data is CompletionEntryData {
  if (!isRecord(data)) return false;
  const hasMessageNumber = typeof data.messageNumber === "number";
  const hasCompletedAt = typeof data.completedAt === "number" && Number.isFinite(data.completedAt);
  return hasMessageNumber && hasCompletedAt;
}

export function restoreCompletions(ctx: ExtensionContext): void {
  let messageNumber = 0;
  for (const entry of ctx.sessionManager.getBranch()) {
    if (entry.type === "message") {
      if (entry.message.role === "user") {
        messageNumber++;
        continue;
      }
      const isStoppedAssistant = entry.message.role === "assistant" && entry.message.stopReason === "stop";
      const isCompletedTurn = isStoppedAssistant && messageNumber > 0 && isFinalAnswer(entry.message);
      if (isCompletedTurn) {
        activitySummaryState.setCompletion(messageNumber, parseTimestamp(entry.timestamp));
      }
      continue;
    }
    const isCompletionEntry = entry.type === "custom" && entry.customType === ACTIVITY_COMPLETION_ENTRY;
    if (isCompletionEntry && isCompletionData(entry.data)) {
      activitySummaryState.setCompletion(entry.data.messageNumber, entry.data.completedAt);
    }
  }
}
