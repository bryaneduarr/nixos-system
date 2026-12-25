import { expect, test } from "bun:test";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import { readTaskOutcome } from "./run-task.ts";

const FINISHED_PROMPT = { timedOut: false, promptError: { state: "absent" } } as const;

function reply(text: string, stopReason: AssistantMessage["stopReason"]): AssistantMessage {
  return {
    role: "assistant",
    content: [{ type: "text", text }],
    api: "anthropic-messages",
    provider: "example",
    model: "model-1",
    usage: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    stopReason,
    timestamp: 0,
  };
}

test("a finished reply is a success and its report is read", () => {
  const messages = [reply("summary: Done.", "stop")];
  const outcome = readTaskOutcome({ messages, promptOutcome: FINISHED_PROMPT, isAbortRequested: false });
  expect(outcome).toMatchObject({ status: "success", report: { summary: "Done.", errors: [] } });
});

test("no reply, a failed prompt and an error stop are errors", () => {
  const failedPrompt = { timedOut: false, promptError: { state: "present", value: "offline" } } as const;
  const messages = [reply("summary: Done.", "stop")];

  expect(readTaskOutcome({ messages: [], promptOutcome: FINISHED_PROMPT, isAbortRequested: false }).status).toBe(
    "error",
  );
  expect(readTaskOutcome({ messages, promptOutcome: failedPrompt, isAbortRequested: false })).toMatchObject({
    status: "error",
    report: { errors: ["offline"] },
  });
  const stoppedByError = [reply("partial", "error")];
  expect(
    readTaskOutcome({ messages: stoppedByError, promptOutcome: FINISHED_PROMPT, isAbortRequested: false }).status,
  ).toBe("error");
});

test("a timeout or an abort is a cancellation even with a complete reply", () => {
  const messages = [reply("summary: Done.", "stop")];
  const timedOut = { timedOut: true, promptError: { state: "absent" } } as const;

  expect(readTaskOutcome({ messages, promptOutcome: timedOut, isAbortRequested: false })).toMatchObject({
    status: "cancelled",
    report: { errors: ["Timed out"] },
  });
  expect(readTaskOutcome({ messages, promptOutcome: FINISHED_PROMPT, isAbortRequested: true }).status).toBe(
    "cancelled",
  );
});
