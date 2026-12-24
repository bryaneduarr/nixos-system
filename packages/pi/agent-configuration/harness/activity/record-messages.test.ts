import { beforeEach, describe, expect, test } from "bun:test";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import { activityStore } from "./activity-store.ts";
import { createAssistantMessageRecorder } from "./events/assistant-events.ts";
import { hydrateAssistantMessage } from "./hydrate-session.ts";
import type { ToolActivityUsage } from "./parsing/subagent-metadata.ts";
import { recordAssistantTurn } from "./record-messages.ts";
import type { AssistantActivitySnapshot } from "./tool-activity.ts";

const TIMING = { cwd: "/tmp", startedAt: 1000, endedAt: 3500 };

const reportedUsage: ToolActivityUsage = {
  usageState: "reported",
  usage: {
    inputTokens: 1200,
    outputTokens: 340,
    cacheReadTokens: 5100,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    totalTokens: 6640,
    contextTokens: { state: "absent" },
    maxContextTokens: { state: "absent" },
  },
};

const unreportedUsage: ToolActivityUsage = { usageState: "unreported" };

const assistantMessage: AssistantMessage = {
  role: "assistant",
  content: [
    { type: "thinking", thinking: "Planning." },
    { type: "text", text: "The result is ready." },
  ],
  api: "anthropic-messages",
  provider: "anthropic",
  model: "test-model",
  usage: {
    input: 300,
    output: 50,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 350,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  },
  stopReason: "stop",
  timestamp: 0,
};

function snapshot(response: string, hasToolCall: boolean): AssistantActivitySnapshot {
  return { thinking: "", thinkingRedacted: false, response, hasToolCall };
}

function recordedNames(): string[] {
  return activityStore.all().map((entry) => entry.toolName);
}

describe("record assistant turn", () => {
  beforeEach(() => {
    activityStore.clear();
  });

  test("a final reply and its token usage are recorded as two entries", () => {
    recordAssistantTurn({
      idSuffix: "turn-1",
      snapshot: snapshot("All done.", false),
      usage: reportedUsage,
      hasApiError: false,
      ...TIMING,
    });

    const [reply, tokens] = activityStore.all();
    expect(recordedNames()).toEqual(["reply", "tokens"]);
    expect(reply).toMatchObject({ id: "reply-turn-1", text: "All done.", startedAt: 1000 });
    expect(tokens).toMatchObject({
      id: "tokens-turn-1",
      text: "in 1.2k \u00b7 out 340 \u00b7 cache read 5.1k \u00b7 cache write 0",
      usage: reportedUsage,
      endedAt: { state: "present", value: 3500 },
    });
  });

  test("text that comes with a tool call is not a final reply", () => {
    recordAssistantTurn({
      idSuffix: "turn-2",
      snapshot: snapshot("Reading the file.", true),
      usage: reportedUsage,
      hasApiError: false,
      ...TIMING,
    });

    expect(recordedNames()).toEqual(["tokens"]);
  });

  test("an API error and unreported usage record nothing extra", () => {
    recordAssistantTurn({
      idSuffix: "turn-3",
      snapshot: snapshot("Error text repeated as a reply.", false),
      usage: unreportedUsage,
      hasApiError: true,
      ...TIMING,
    });
    recordAssistantTurn({
      idSuffix: "turn-4",
      snapshot: snapshot("   ", false),
      usage: unreportedUsage,
      hasApiError: false,
      ...TIMING,
    });

    expect(recordedNames()).toEqual([]);
  });
});

describe("hydrate assistant message", () => {
  beforeEach(() => {
    activityStore.clear();
  });

  test("a resumed assistant message restores thinking, its reply, and its token usage in order", () => {
    hydrateAssistantMessage({
      entryId: "entry-1",
      message: {
        role: "assistant",
        content: [
          { type: "thinking", thinking: "Considering the question." },
          { type: "text", text: "Here is the answer." },
        ],
        usage: { input: 900, output: 120, cacheRead: 4000, cacheWrite: 10, totalTokens: 5030 },
      },
      cwd: "/tmp",
      startedAt: 5000,
    });

    const entries = activityStore.all();
    expect(entries.map((entry) => entry.toolName)).toEqual(["thinking", "reply", "tokens"]);
    expect(entries[1]).toMatchObject({ text: "Here is the answer." });
    expect(entries[2]).toMatchObject({ text: "in 900 \u00b7 out 120 \u00b7 cache read 4.0k \u00b7 cache write 10" });
  });

  test("a resumed message without reported usage restores no token entry", () => {
    hydrateAssistantMessage({
      entryId: "entry-2",
      message: { role: "assistant", content: [{ type: "text", text: "No usage here." }] },
      cwd: "/tmp",
      startedAt: 5000,
    });

    expect(activityStore.all().map((entry) => entry.toolName)).toEqual(["reply"]);
  });
});

describe("create assistant message recorder", () => {
  beforeEach(() => {
    activityStore.clear();
  });

  test("a streamed final reply is recorded with its token usage when the message ends", () => {
    const recorder = createAssistantMessageRecorder();

    recorder.start(assistantMessage);
    recorder.update(assistantMessage, "/tmp");
    expect(recordedNames()).toEqual(["thinking"]);

    recorder.end(assistantMessage, "/tmp");
    expect(recordedNames()).toEqual(["thinking", "reply", "tokens"]);
  });

  test("a message that never started records no reply or tokens", () => {
    createAssistantMessageRecorder().end(assistantMessage, "/tmp");

    expect(recordedNames()).toEqual([]);
  });
});
