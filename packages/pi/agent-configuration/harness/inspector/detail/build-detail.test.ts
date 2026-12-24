import { beforeEach, describe, expect, test } from "bun:test";
import { activityStore } from "../../activity/activity-store.ts";
import { recordTokens } from "../../activity/record-messages.ts";
import { NO_TOOL_RESULT_FIELDS } from "../../activity/tool-activity.ts";
import { TEST_CWD } from "../../subagents/card/subagent-card.test-double.ts";
import { buildDetail } from "./build-detail.ts";

describe("buildDetail", () => {
  test("task detail summarizes title, model, reasoning, tool calls, tokens, and context without dots", () => {
    activityStore.clear();

    const entry = activityStore.begin({
      id: "task-1",
      toolName: "task",
      args: { title: "Locate pi harness", mission: "Locate files" },
      cwd: TEST_CWD,
      startedAt: 1000,
    });
    const subagentCalls = Array.from({ length: 5 }, (_, index) => ({
      id: `call-${index}`,
      toolName: "read",
      args: {},
      status: "success" as const,
      text: "",
      startedAt: 1000,
      endedAt: { state: "present", value: 1100 } as const,
    }));

    activityStore.finish(entry.id, {
      ...NO_TOOL_RESULT_FIELDS,
      text: "done",
      status: "success",
      endedAt: 2000,
      usage: {
        usageState: "reported",
        usage: {
          inputTokens: 1000,
          outputTokens: 1000,
          cacheReadTokens: 17000,
          cacheWriteTokens: 0,
          reasoningTokens: 0,
          totalTokens: 19000,
          contextTokens: { state: "present", value: 12000 },
          maxContextTokens: { state: "absent" },
        },
      },
      model: {
        state: "present",
        value: {
          provider: "test",
          id: "sample",
          name: { state: "absent" },
          reasoning: { state: "present", value: true },
          contextWindow: { state: "present", value: 272000 },
        },
      },
      thinkingLevel: { state: "present", value: "low" },
      sub: subagentCalls,
    });

    const current = activityStore.lookup(entry.id);
    if (!current.found) throw new Error("task entry was not recorded");
    const lines = buildDetail({
      row: { level: "entry", entry: current.entry },
      width: 80,
      artifact: { kind: "tool-result" },
    }).map((line) => line.text);
    const text = lines.join("\n");

    expect(lines[0]).toMatch(/^TASK {2}SUCCESS {2}/);
    expect(lines[1]).toBe("");
    expect(lines).toContain("Locate pi harness");
    expect(lines).toContain("STATUS     done");
    expect(lines).toContain("MODEL      test/sample");
    expect(lines).toContain("REASONING  low");
    expect(lines).toContain("TOOLS      5 calls  0 running  0 failed");
    expect(lines).toContain(
      "TOKENS     total 19k  input 1.0k  output 1.0k  cache read 17k  cache write 0  reasoning 0",
    );
    expect(lines).toContain("CONTEXT    12k/272k (4.4%)");
    expect(text).not.toContain("\u00b7");
    expect(text).not.toContain("\u2014");
  });

  test("task input shows the effective role and default tools", () => {
    activityStore.clear();

    const entry = activityStore.begin({
      id: "task-role",
      toolName: "task",
      args: {
        title: "Inspect parser",
        mission: "Map parser behavior",
        role: "explore",
      },
      cwd: TEST_CWD,
      startedAt: 1000,
    });
    activityStore.finish(entry.id, {
      ...NO_TOOL_RESULT_FIELDS,
      text: "done",
      status: "success",
      endedAt: 2000,
    });

    const detail = buildDetail({ row: { level: "entry", entry }, width: 100, artifact: { kind: "tool-result" } });
    const text = detail.map((line) => line.text).join("\n");

    expect(text).toContain("role: explore");
    expect(text).toContain("effective tools: read, grep, find, ls");
  });
});

describe("pseudo entry lines", () => {
  beforeEach(() => {
    activityStore.clear();
  });

  test("the detail of a token entry lists every count and notes that reasoning is part of output", () => {
    recordTokens(
      { id: "tokens-1", cwd: "/tmp", startedAt: 0, endedAt: 1500 },
      {
        inputTokens: 1234,
        outputTokens: 340,
        cacheReadTokens: 5100,
        cacheWriteTokens: 0,
        reasoningTokens: 120,
        totalTokens: 6674,
        contextTokens: { state: "absent" },
        maxContextTokens: { state: "absent" },
      },
    );
    const entry = activityStore.all()[0];
    if (entry === undefined) throw new Error("The token entry was not recorded.");

    const text = buildDetail({ row: { level: "entry", entry }, width: 60, artifact: { kind: "tool-result" } })
      .map((line) => line.text)
      .join("\n");

    expect(text).toContain("TOKENS");
    expect(text).toContain("Input       1,234");
    expect(text).toContain("Cache read  5,100");
    expect(text).toContain("Reasoning   120 (included in output)");
    expect(text).toContain("Total       6,674");
  });
});
