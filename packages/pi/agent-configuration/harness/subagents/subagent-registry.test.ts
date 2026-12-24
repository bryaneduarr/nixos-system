import { expect, test } from "bun:test";
import { absent } from "./roles/task-roles.test-double.ts";
import { resolveTaskRole } from "./roles/task-roles.ts";
import {
  cancelSubagent,
  createImplementationQueue,
  createSubagentRegistry,
  formatSubagentRuns,
  NO_MATCHING_SUBAGENTS_MESSAGE,
  SUBAGENT_NOT_RUNNING_MESSAGE,
  selectSubagentRuns,
} from "./subagent-registry.ts";
import { createTaskProgress } from "./tasks/track-task-progress.ts";

function createGate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });

  return { opened, open: () => open() };
}

test("cancelling an unknown subagent says none is running", () => {
  expect(cancelSubagent(createSubagentRegistry(), "missing")).toBe(SUBAGENT_NOT_RUNNING_MESSAGE);
});

test("implementation tasks run one at a time", async () => {
  const queue = createImplementationQueue();
  let active = 0;
  let peak = 0;
  const firstStarted = createGate();
  const firstGate = createGate();
  const events: string[] = [];

  const first = queue.run(async () => {
    active += 1;
    peak = Math.max(peak, active);
    events.push("first started");
    firstStarted.open();
    await firstGate.opened;
    events.push("first finished");
    active -= 1;
  });
  await firstStarted.opened;

  const second = queue.run(async () => {
    active += 1;
    peak = Math.max(peak, active);
    events.push("second started");
    active -= 1;
  });
  await Promise.resolve();

  expect(events).toEqual(["first started"]);
  firstGate.open();
  await Promise.all([first, second]);

  expect(peak).toBe(1);
  expect(events).toEqual(["first started", "first finished", "second started"]);
});

test("no runs read as no matching subagents", () => {
  expect(formatSubagentRuns([])).toBe(NO_MATCHING_SUBAGENTS_MESSAGE);
});

test("each run is one line with its id, title, status, and current step", () => {
  const role = resolveTaskRole({ role: absent, tools: absent, verificationCommands: absent });
  const runs = [createTaskProgress("run-1", "Inspect parser", role), createTaskProgress("run-2", "Fix bug", role)];

  expect(formatSubagentRuns(runs)).toBe(
    "run-1 \u00b7 Inspect parser \u00b7 running \u00b7 Starting\nrun-2 \u00b7 Fix bug \u00b7 running \u00b7 Starting",
  );
});

test("an empty registry yields no runs for an empty or unknown id", () => {
  const registry = createSubagentRegistry();

  expect(selectSubagentRuns(registry, "")).toEqual([]);
  expect(selectSubagentRuns(registry, "missing")).toEqual([]);
});
