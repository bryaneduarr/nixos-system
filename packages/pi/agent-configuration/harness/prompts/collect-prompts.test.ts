import { expect, test } from "bun:test";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import { ENTRY_TIMESTAMP } from "./browser/prompt-browser.test-double.ts";
import { collectAgentOutputs, collectPrompts } from "./collect-prompts.ts";

const usage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

function assistantEntry(id: string, content: AssistantMessage["content"]): SessionEntry {
  return {
    type: "message",
    id,
    parentId: null,
    timestamp: ENTRY_TIMESTAMP,
    message: {
      role: "assistant",
      content,
      api: "anthropic-messages",
      provider: "anthropic",
      model: "test-model",
      usage,
      stopReason: "stop",
      timestamp: 1,
    },
  } satisfies SessionEntry;
}

test("agent outputs keep only reply text, newest first", () => {
  const branch: SessionEntry[] = [
    {
      type: "message",
      id: "u",
      parentId: null,
      timestamp: ENTRY_TIMESTAMP,
      message: { role: "user", content: "question", timestamp: 0 },
    },
    assistantEntry("a1", [{ type: "text", text: "first reply" }]),
    assistantEntry("a2", [
      { type: "thinking", thinking: "hidden" },
      { type: "toolCall", id: "c", name: "read", arguments: {} },
    ]),
    assistantEntry("a3", [
      { type: "text", text: "second" },
      { type: "text", text: "reply" },
    ]),
  ];

  expect(collectAgentOutputs(branch)).toEqual([
    { text: "second\nreply", label: "1.", turn: { kind: "turn", turnsFromLatest: 0 } },
    { text: "first reply", label: "2.", turn: { kind: "turn", turnsFromLatest: 0 } },
  ]);
});

test("each output records how many turns before the latest one it belongs to", () => {
  const userEntry = (id: string): SessionEntry => ({
    type: "message",
    id,
    parentId: null,
    timestamp: ENTRY_TIMESTAMP,
    message: { role: "user", content: id, timestamp: 0 },
  });
  const branch: SessionEntry[] = [
    userEntry("u1"),
    assistantEntry("a1", [{ type: "text", text: "first" }]),
    userEntry("u2"),
    assistantEntry("a2", [{ type: "text", text: "second" }]),
    assistantEntry("a3", [{ type: "text", text: "third" }]),
  ];

  expect(collectAgentOutputs(branch).map((output) => [output.text, output.turn])).toEqual([
    ["third", { kind: "turn", turnsFromLatest: 0 }],
    ["second", { kind: "turn", turnsFromLatest: 0 }],
    ["first", { kind: "turn", turnsFromLatest: 1 }],
  ]);
});

test("collection uses only the current branch and preserves an unsent whitespace draft", () => {
  const draft = " \n\te\u0301";
  const branch: SessionEntry[] = [
    {
      type: "message",
      id: "1",
      parentId: null,
      timestamp: ENTRY_TIMESTAMP,
      message: { role: "user", content: "earlier", timestamp: 1 },
    },
    {
      type: "custom_message",
      id: "2",
      parentId: "1",
      timestamp: ENTRY_TIMESTAMP,
      customType: "note",
      content: "excluded custom",
      display: false,
    },
    {
      type: "message",
      id: "4",
      parentId: "2",
      timestamp: ENTRY_TIMESTAMP,
      message: {
        role: "assistant",
        content: [{ type: "text", text: "excluded response" }],
        api: "anthropic-messages",
        provider: "anthropic",
        model: "test-model",
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "stop",
        timestamp: 3,
      },
    },
    {
      type: "message",
      id: "3",
      parentId: "2",
      timestamp: ENTRY_TIMESTAMP,
      message: {
        role: "user",
        content: [
          { type: "text", text: "latest" },
          { type: "image", data: "", mimeType: "image/png" },
          { type: "text", text: "raw" },
        ],
        timestamp: 2,
      },
    },
  ];
  const branchBefore = structuredClone(branch);
  expect(collectPrompts(branch, draft).map((prompt) => prompt.text)).toEqual([draft, "latest\nraw", "earlier"]);
  expect(branch).toEqual(branchBefore);
  expect(collectPrompts([], draft)).toEqual([{ label: "Draft", text: draft, turn: { kind: "draft" } }]);
  expect(collectPrompts([], "")).toEqual([]);
});

test("a prompt without text still counts as a turn", () => {
  const userEntry = (
    id: string,
    content: string | { type: "image"; data: string; mimeType: string }[],
  ): SessionEntry => ({
    type: "message",
    id,
    parentId: null,
    timestamp: ENTRY_TIMESTAMP,
    message: { role: "user", content, timestamp: 0 },
  });
  const branch = [
    userEntry("1", "first"),
    userEntry("2", [{ type: "image", data: "", mimeType: "image/png" }]),
    userEntry("3", "third"),
  ];

  expect(collectPrompts(branch, "").map((prompt) => [prompt.text, prompt.turn])).toEqual([
    ["third", { kind: "turn", turnsFromLatest: 0 }],
    ["first", { kind: "turn", turnsFromLatest: 2 }],
  ]);
});
