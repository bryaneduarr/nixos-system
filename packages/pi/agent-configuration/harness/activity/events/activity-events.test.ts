import { afterAll, beforeEach, expect, test } from "bun:test";
import { activityStore } from "../activity-store.ts";
import { activitySummaryState, activityVisibility } from "../summary/summary-state.ts";
import { type BranchMessage, createActivityExtensionApi, createBranchContext } from "./activity-events.test-double.ts";
import { installActivityEvents } from "./activity-events.ts";

const QUESTION: BranchMessage = { id: "question", message: { role: "user", content: "Read the file." } };
const CALL: BranchMessage = {
  id: "call",
  message: { role: "assistant", content: [{ type: "toolCall", id: "read-1", name: "read", arguments: {} }] },
};
const RESULT: BranchMessage = {
  id: "result",
  message: { role: "toolResult", toolCallId: "read-1", toolName: "read", content: [{ type: "text", text: "ok" }] },
};
const OTHER_QUESTION: BranchMessage = { id: "other", message: { role: "user", content: "Something else." } };

function resetActivity(): void {
  activityStore.clear();
  activitySummaryState.clearCompletions();
  activityVisibility.reset();
}

beforeEach(resetActivity);
afterAll(resetActivity);

function statusOf(id: string): string {
  const lookup = activityStore.lookup(id);
  return lookup.found ? lookup.entry.status : "missing";
}

test("a call without a result is shown as failed after a resume", () => {
  const { api, send } = createActivityExtensionApi();
  installActivityEvents(api);

  send("session_start", createBranchContext([QUESTION, CALL]));
  expect(statusOf("read-1")).toBe("error");

  send("session_start", createBranchContext([QUESTION, CALL, RESULT]));
  expect(statusOf("read-1")).toBe("success");
});

test("moving to another branch replaces the activity of the old one", () => {
  const { api, send } = createActivityExtensionApi();
  installActivityEvents(api);
  send("session_start", createBranchContext([QUESTION, CALL, RESULT]));

  send("session_tree", createBranchContext([OTHER_QUESTION]));

  expect(activityStore.all().map((entry) => entry.text)).toEqual(["Something else."]);
});

test("a settled turn records when its prompt was completed", () => {
  const { api, send, entries } = createActivityExtensionApi();
  installActivityEvents(api);
  const ctx = createBranchContext([QUESTION]);
  send("session_start", ctx);

  send("agent_start", ctx);
  send("agent_settled", ctx);

  expect(activitySummaryState.isWorking()).toBe(false);
  expect(activitySummaryState.completion(1).state).toBe("present");
  expect(entries).toMatchObject([{ type: "harness-activity-completion", data: { messageNumber: 1 } }]);
});
