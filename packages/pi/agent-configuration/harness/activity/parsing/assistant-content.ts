import { oneLine } from "../../values/text-lines.ts";
import { isRecord, type ValueState } from "../../values/value-state.ts";
import { activityStore } from "../activity-store.ts";
import {
  type AgentActivityPhase,
  API_ERROR_ACTIVITY_NAME,
  type AssistantActivitySnapshot,
  MESSAGE_ACTIVITY_NAME,
  THINKING_ACTIVITY_NAME,
  type ToolActivity,
} from "../tool-activity.ts";

const TITLE_PATTERN = /^(?:\*\*(.+?)\*\*|#{1,6}\s+(.+))$/;

export type AssistantActivityLookup =
  | { readonly found: true; readonly snapshot: AssistantActivitySnapshot }
  | { readonly found: false };

export function readApiError(message: unknown): ValueState<string> {
  if (!isRecord(message) || message.role !== "assistant" || message.stopReason !== "error") return { state: "absent" };
  const errorMessage = message.errorMessage;
  const hasErrorMessage = typeof errorMessage === "string" && errorMessage.trim() !== "";
  return hasErrorMessage ? { state: "present", value: errorMessage } : { state: "absent" };
}

export function readAssistantActivity(message: unknown): AssistantActivityLookup {
  if (!isRecord(message) || message.role !== "assistant" || !Array.isArray(message.content)) {
    return { found: false };
  }
  const parts = message.content.filter(isRecord).filter((part) => typeof part.type === "string");
  const thinkingParts = parts.filter((part) => part.type === "thinking");
  return {
    found: true,
    snapshot: {
      thinking: thinkingParts.map((part) => (typeof part.thinking === "string" ? part.thinking : "")).join(""),
      thinkingRedacted: thinkingParts.some((part) => part.redacted === true),
      response: parts
        .flatMap((part) => (part.type === "text" && typeof part.text === "string" ? [part.text] : []))
        .join(""),
      hasToolCall: parts.some((part) => part.type === "toolCall"),
    },
  };
}

export function isTextPart(part: unknown): part is { readonly type: "text"; readonly text: string } {
  return isRecord(part) && part.type === "text" && typeof part.text === "string";
}

export function readUserMessageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(isTextPart)
    .map((part) => part.text)
    .join("\n");
}

export function countMessageEntries(): number {
  return activityStore.all().filter((entry) => entry.toolName === MESSAGE_ACTIVITY_NAME).length;
}

function isMessageEntry(entry: ToolActivity, messageNumber: number): boolean {
  return entry.toolName === MESSAGE_ACTIVITY_NAME && entry.args.number === messageNumber;
}

export function isRecordedApiErrorText(markdown: string): boolean {
  const text = markdown.trim();
  return activityStore.all().some((entry) => entry.toolName === API_ERROR_ACTIVITY_NAME && entry.text.trim() === text);
}

export function readMessageEntries(messageNumber: number): readonly ToolActivity[] {
  const entries = activityStore.all();
  const messageIndex = entries.findIndex((entry) => isMessageEntry(entry, messageNumber));
  if (messageIndex < 0) return [];
  const nextMessageIndex = entries.findIndex(
    (entry, index) => index > messageIndex && entry.toolName === MESSAGE_ACTIVITY_NAME,
  );
  return entries.slice(messageIndex + 1, nextMessageIndex < 0 ? undefined : nextMessageIndex);
}

export function readMessageStartedAt(messageNumber: number): ValueState<number> {
  const messageEntry = activityStore.all().find((entry) => isMessageEntry(entry, messageNumber));
  return messageEntry === undefined ? { state: "absent" } : { state: "present", value: messageEntry.startedAt };
}

export function phaseForAssistantEvent(eventType: string, hasToolCall: boolean): AgentActivityPhase {
  if (eventType === "start" || eventType.startsWith("thinking")) return "thinking";
  if (eventType.startsWith("toolcall") || hasToolCall) return "working";
  return "responding";
}

function readLineTitle(line: string): string[] {
  const match = line.trim().match(TITLE_PATTERN);
  if (match === null) return [];
  const titleText = match[1] ?? match[2];
  return titleText === undefined ? [] : [oneLine(titleText)];
}

export function readThinkingTitles(messageNumber: number): string[] {
  const titles = readMessageEntries(messageNumber)
    .filter((entry) => entry.toolName === THINKING_ACTIVITY_NAME)
    .flatMap((entry) => entry.text.split("\n").flatMap(readLineTitle));
  return titles.filter((title, index) => titles.indexOf(title) === index);
}
