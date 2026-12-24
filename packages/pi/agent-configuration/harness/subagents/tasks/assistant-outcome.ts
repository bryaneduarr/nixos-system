import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { isTextPart } from "../../activity/parsing/assistant-content.ts";
import type { SubagentUsage } from "../../activity/parsing/subagent-metadata.ts";
import { isRecord, toValueState, type ValueState } from "../../values/value-state.ts";

export const ABORTED_STOP_REASON = "aborted";
export const ERROR_STOP_REASON = "error";

const USAGE_FIELDS = [
  ["inputTokens", "input"],
  ["outputTokens", "output"],
  ["cacheReadTokens", "cacheRead"],
  ["cacheWriteTokens", "cacheWrite"],
  ["reasoningTokens", "reasoning"],
] as const;

interface AssistantOutcome {
  readonly stopReason: ValueState<string>;
  readonly errorMessage: ValueState<string>;
}

function isAssistantMessage(message: AgentMessage): message is AssistantMessage {
  return message.role === "assistant";
}

export function textContent(content: unknown): string {
  if (!Array.isArray(content)) return "";

  return content
    .filter(isTextPart)
    .map((part) => part.text)
    .join("\n");
}

export function finalAssistantText(messages: AgentSession["messages"]): string {
  return messages
    .filter(isAssistantMessage)
    .map((message) => textContent(message.content).trim())
    .reduce((lastText, text) => (text === "" ? lastText : text), "");
}

export function readAssistantOutcome(messages: AgentSession["messages"]): AssistantOutcome {
  const lastAssistantMessage = messages.filter(isAssistantMessage).at(-1);
  if (!lastAssistantMessage) {
    return { stopReason: { state: "absent" }, errorMessage: { state: "absent" } };
  }

  return {
    stopReason: { state: "present", value: lastAssistantMessage.stopReason },
    errorMessage: toValueState(lastAssistantMessage.errorMessage),
  };
}

export function usageFromMessages(
  messages: AgentSession["messages"],
  contextTokens: ValueState<number>,
): SubagentUsage {
  const usage: SubagentUsage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
    contextTokens,
    maxContextTokens: { state: "absent" },
  };

  for (const message of messages.filter(isAssistantMessage)) {
    const messageUsage = message.usage;
    if (!isRecord(messageUsage)) continue;

    for (const [target, source] of USAGE_FIELDS) {
      const tokens = messageUsage[source];
      if (typeof tokens !== "number" || !Number.isFinite(tokens)) continue;

      usage[target] += tokens;
    }
  }

  usage.totalTokens = usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
  return usage;
}
