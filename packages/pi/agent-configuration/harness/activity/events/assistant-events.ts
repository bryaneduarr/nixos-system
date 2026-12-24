import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { ValueState } from "../../values/value-state.ts";
import { activityStore } from "../activity-store.ts";
import {
  type AssistantActivityLookup,
  phaseForAssistantEvent,
  readApiError,
  readAssistantActivity,
} from "../parsing/assistant-content.ts";
import { readSubagentUsage } from "../parsing/subagent-metadata.ts";
import {
  recordApiError,
  recordAssistantTurn,
  recordThinking,
  recordUpdate,
  recordUserMessage,
} from "../record-messages.ts";
import { type AgentActivityPhase, NO_TOOL_RESULT_FIELDS } from "../tool-activity.ts";
import type { ActivityPublisher } from "./activity-events.ts";

interface AssistantMessageRecorder {
  reset(): void;
  start(message: AgentMessage): void;
  update(message: AgentMessage, cwd: string): AssistantActivityLookup;
  end(message: AgentMessage, cwd: string): AssistantActivityLookup;
}

export function createAssistantMessageRecorder(): AssistantMessageRecorder {
  let thinkingId: ValueState<string> = { state: "absent" };
  let updateId: ValueState<string> = { state: "absent" };
  let messageStartedAt: ValueState<number> = { state: "absent" };
  let sequence = 0;

  return {
    reset() {
      thinkingId = { state: "absent" };
      updateId = { state: "absent" };
      messageStartedAt = { state: "absent" };
    },
    start(message) {
      if (!readAssistantActivity(message).found) return;
      sequence++;
      messageStartedAt = { state: "present", value: Date.now() };
      thinkingId = { state: "present", value: `thinking-live-${sequence}` };
      updateId = { state: "present", value: `update-live-${sequence}` };
    },
    update(message, cwd) {
      const assistantActivity = readAssistantActivity(message);
      if (!assistantActivity.found) return assistantActivity;
      if (thinkingId.state === "present")
        recordThinking({ id: thinkingId.value, text: assistantActivity.snapshot.thinking, cwd, startedAt: Date.now() });
      if (updateId.state === "present" && assistantActivity.snapshot.hasToolCall)
        recordUpdate({ id: updateId.value, text: assistantActivity.snapshot.response, cwd, startedAt: Date.now() });
      return assistantActivity;
    },
    end(message, cwd) {
      const assistantActivity = readAssistantActivity(message);
      if (!assistantActivity.found) return assistantActivity;
      const { thinking, response, hasToolCall } = assistantActivity.snapshot;
      if (thinkingId.state === "present" && thinking) {
        recordThinking({ id: thinkingId.value, text: thinking, cwd, startedAt: Date.now() });
        activityStore.finish(thinkingId.value, {
          ...NO_TOOL_RESULT_FIELDS,
          text: thinking,
          status: "success",
          endedAt: Date.now(),
        });
      }
      thinkingId = { state: "absent" };
      if (updateId.state === "present" && hasToolCall && response.trim()) {
        recordUpdate({ id: updateId.value, text: response, cwd, startedAt: Date.now() });
        activityStore.finish(updateId.value, {
          ...NO_TOOL_RESULT_FIELDS,
          text: response,
          status: "success",
          endedAt: Date.now(),
        });
      }
      updateId = { state: "absent" };
      const apiError = readApiError(message);
      if (apiError.state === "present")
        recordApiError({ id: `api-error-live-${sequence}`, message: apiError.value, cwd, occurredAt: Date.now() });
      if (messageStartedAt.state === "present") {
        recordAssistantTurn({
          idSuffix: `live-${sequence}`,
          snapshot: assistantActivity.snapshot,
          usage: readSubagentUsage(message),
          hasApiError: apiError.state === "present",
          cwd,
          startedAt: messageStartedAt.value,
          endedAt: Date.now(),
        });
      }
      messageStartedAt = { state: "absent" };
      return assistantActivity;
    },
  };
}

function publishAssistantText(assistantActivity: AssistantActivityLookup, phase: AgentActivityPhase): void {
  if (!assistantActivity.found) return;
  activityStore.setPhase(phase);
  activityStore.setAssistantText({
    thinking: assistantActivity.snapshot.thinking,
    thinkingRedacted: assistantActivity.snapshot.thinkingRedacted,
    response: assistantActivity.snapshot.response,
    updatedAt: Date.now(),
  });
}

export function installAssistantMessageEvents(
  pi: ExtensionAPI,
  publisher: ActivityPublisher,
  assistantRecorder: AssistantMessageRecorder,
): void {
  let userMessageSequence = 0;

  pi.on("message_start", (event, ctx) => {
    if (event.message.role === "user") {
      userMessageSequence++;
      recordUserMessage({
        id: `message-live-${userMessageSequence}`,
        content: event.message.content,
        cwd: ctx.cwd,
        startedAt: Date.now(),
      });
      publisher.publish(ctx);
      return;
    }
    assistantRecorder.start(event.message);
  });

  pi.on("message_update", (event, ctx) => {
    const assistantActivity = assistantRecorder.update(event.message, ctx.cwd);
    if (!assistantActivity.found) return;
    publisher.touch(ctx);
    const phase = phaseForAssistantEvent(event.assistantMessageEvent.type, assistantActivity.snapshot.hasToolCall);
    publishAssistantText(assistantActivity, phase);
  });

  pi.on("message_end", (event, ctx) => {
    publisher.touch(ctx);
    const assistantActivity = assistantRecorder.end(event.message, ctx.cwd);
    if (!assistantActivity.found) return;
    publisher.publish(ctx);
    publishAssistantText(assistantActivity, assistantActivity.snapshot.hasToolCall ? "working" : "responding");
  });
}
