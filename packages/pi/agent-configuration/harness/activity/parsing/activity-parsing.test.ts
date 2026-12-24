import { expect, test } from "bun:test";
import type { TaskProgress } from "../../subagents/tasks/task-progress.ts";
import { readApiError, readAssistantActivity } from "./assistant-content.ts";
import { readSubagentMetadata, readSubagentUsage } from "./subagent-metadata.ts";
import { readToolResultFields } from "./tool-result-fields.ts";

const progress: TaskProgress = {
  id: "run-1",
  title: "Map parser",
  role: "task",
  tools: ["read"],
  verificationCommands: [],
  currentTask: "Completed",
  status: "success",
  model: {
    state: "present",
    value: {
      provider: "example",
      id: "sample",
      name: { state: "present", value: "Sample" },
      reasoning: { state: "present", value: true },
      contextWindow: { state: "present", value: 1000 },
    },
  },
  thinkingLevel: { state: "present", value: "high" },
  activity: [
    {
      id: "call-1",
      toolName: "read",
      args: {},
      status: "success",
      text: "",
      startedAt: 1,
      endedAt: { state: "present", value: 2 },
    },
  ],
  usage: {
    usageState: "reported",
    usage: {
      inputTokens: 1,
      outputTokens: 2,
      cacheReadTokens: 3,
      cacheWriteTokens: 4,
      reasoningTokens: 5,
      totalTokens: 10,
      contextTokens: { state: "present", value: 7 },
      maxContextTokens: { state: "absent" },
    },
  },
};

test("subagent metadata keeps the model and marks an invalid context window as absent", () => {
  expect(readSubagentMetadata({ model: { provider: "example", id: "sample", contextWindow: -1 } })).toEqual({
    model: {
      state: "present",
      value: {
        provider: "example",
        id: "sample",
        name: { state: "absent" },
        reasoning: { state: "absent" },
        contextWindow: { state: "absent" },
      },
    },
    thinkingLevel: { state: "absent" },
  });
});

test("subagent usage keeps reported counts and sums them when no total is reported", () => {
  expect(readSubagentUsage({ usage: { inputTokens: 2, outputTokens: 3, contextTokens: 4 } })).toMatchObject({
    usageState: "reported",
    usage: {
      inputTokens: 2,
      outputTokens: 3,
      totalTokens: 5,
      contextTokens: { state: "present", value: 4 },
    },
  });
});

test("task progress supplies the model, reasoning, usage, and tool calls of a subagent", () => {
  const fields = readToolResultFields(progress);

  expect(fields.model).toEqual(progress.model);
  expect(fields.thinkingLevel).toEqual(progress.thinkingLevel);
  expect(fields.usage).toEqual(progress.usage);
  expect(fields.sub).toEqual(progress.activity);
  expect(fields.details).toEqual({ state: "present", value: progress });
});

test("legacy flat progress still supplies its model and usage", () => {
  const fields = readToolResultFields({
    id: "run-1",
    title: "Map parser",
    role: "task",
    tools: [],
    verificationCommands: [],
    currentTask: "Completed",
    status: "success",
    model: { provider: "example", id: "sample" },
    thinkingLevel: "low",
    usage: { inputTokens: 2, outputTokens: 3 },
  });

  expect(fields.model.state).toBe("present");
  expect(fields.thinkingLevel).toEqual({ state: "present", value: "low" });
  expect(fields.usage).toMatchObject({ usageState: "reported", usage: { totalTokens: 5 } });
});

test("a result that is not task progress leaves the subagent fields unset", () => {
  expect(readToolResultFields({ output: "text" })).toEqual({
    details: { state: "absent" },
    sub: [],
    usage: { usageState: "unreported" },
    model: { state: "absent" },
    thinkingLevel: { state: "absent" },
  });
});

test("only assistant messages that stopped with an error message report an API error", () => {
  const failed = { role: "assistant", content: [], stopReason: "error", errorMessage: "API Error: overloaded" };

  expect(readApiError(failed)).toEqual({ state: "present", value: "API Error: overloaded" });
  expect(readApiError({ ...failed, stopReason: "stop" })).toEqual({ state: "absent" });
  expect(readApiError({ ...failed, errorMessage: " " })).toEqual({ state: "absent" });
  expect(readApiError({ ...failed, role: "user" })).toEqual({ state: "absent" });
  expect(readApiError("not a message")).toEqual({ state: "absent" });
});

test("assistant activity reports nothing for a non-assistant message", () => {
  expect(readAssistantActivity({ role: "user", content: [] })).toEqual({ found: false });
});

test("assistant activity reads redacted thinking, response text, and tool calls", () => {
  expect(
    readAssistantActivity({
      role: "assistant",
      content: [
        { type: "thinking", thinking: "reason", redacted: true },
        { type: "text", text: "answer" },
        { type: "toolCall" },
      ],
    }),
  ).toEqual({
    found: true,
    snapshot: { thinking: "reason", thinkingRedacted: true, response: "answer", hasToolCall: true },
  });
});
