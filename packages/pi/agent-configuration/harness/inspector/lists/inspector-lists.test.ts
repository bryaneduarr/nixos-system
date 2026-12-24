import { beforeEach, describe, expect, test } from "bun:test";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { activityStore } from "../../activity/activity-store.ts";
import type { SubToolActivity } from "../../activity/parsing/subagent-metadata.ts";
import { NO_TOOL_RESULT_FIELDS, type ToolActivity } from "../../activity/tool-activity.ts";
import { formatTime } from "../../values/format-measures.ts";
import type { InspectorPage } from "../navigation/inspector-navigation.ts";
import { buildInspectorRows, type InspectorRow } from "./inspector-rows.ts";
import { renderSubagentList } from "./subagent-table.ts";
import { renderToolList } from "./tool-list.ts";

const plainTheme = {
  fg: (_color: string, text: string) => text,
  bg: (_color: string, text: string) => text,
} satisfies Pick<Theme, "fg" | "bg">;

function begin(id: string, toolName: string, args: Record<string, unknown> = {}): void {
  activityStore.begin({ id, toolName, args, cwd: "/tmp", startedAt: 0 });
}

function rowName(row: InspectorRow): string {
  return row.level === "sub" ? row.sub.id : row.entry.toolName;
}

function listedNames(page: InspectorPage, expandedTasks: ReadonlySet<string> = new Set()): string[] {
  return buildInspectorRows({ page, expandedTasks, openedSubagent: { kind: "selected", id: "s" } }).map(rowName);
}

function subCall(id: string, toolName: string, startedAt: number): SubToolActivity {
  return { id, toolName, args: {}, status: "running", text: "", startedAt, endedAt: { state: "absent" } };
}

function recordedSubagent(): ToolActivity {
  activityStore.clear();
  activityStore.begin({
    id: "s",
    toolName: "task",
    args: { title: "Map parser" },
    cwd: "/tmp",
    startedAt: Date.now() - 65_000,
  });
  activityStore.update("s", {
    ...NO_TOOL_RESULT_FIELDS,
    text: "",
    status: { state: "absent" },
    thinkingLevel: { state: "present", value: "high" },
    model: {
      state: "present",
      value: {
        provider: "example",
        id: "sample-model",
        name: { state: "present", value: "Sample model" },
        reasoning: { state: "present", value: true },
        contextWindow: { state: "present", value: 200_000 },
      },
    },
    usage: {
      usageState: "reported",
      usage: {
        inputTokens: 40_000,
        outputTokens: 2_000,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        reasoningTokens: 0,
        totalTokens: 42_000,
        contextTokens: { state: "present", value: 30_000 },
        maxContextTokens: { state: "present", value: 30_000 },
      },
    },
  });
  const lookup = activityStore.lookup("s");
  if (!lookup.found) throw new Error("subagent entry was not recorded");
  return lookup.entry;
}

describe("build inspector rows", () => {
  beforeEach(() => {
    activityStore.clear();
    begin("m", "message", { number: 1 });
    begin("t", "thinking");
    begin("r", "read", { path: "a.ts" });
    begin("s", "task", { title: "Map parser" });
    activityStore.update("s", {
      ...NO_TOOL_RESULT_FIELDS,
      text: "",
      status: { state: "absent" },
      sub: [
        {
          id: "s-read",
          toolName: "read",
          args: {},
          status: "success",
          text: "",
          startedAt: 1,
          endedAt: { state: "absent" },
        },
        {
          id: "s-run",
          toolName: "run",
          args: {},
          status: "running",
          text: "",
          startedAt: 2,
          endedAt: { state: "absent" },
        },
      ],
    });
    begin("p", "reply");
    begin("k", "tokens");
    begin("w", "warning");
    begin("e", "api error");
  });

  test("the history page lists only what the agent did besides tool calls, in order", () => {
    expect(listedNames("history")).toEqual(["thinking", "reply", "tokens", "warning", "api error"]);
  });

  test("the tools page lists every subagent tool call only once the task is expanded", () => {
    expect(listedNames("tools")).toEqual(["read", "task"]);
    expect(listedNames("tools", new Set(["s"]))).toEqual(["read", "task", "s-read", "s-run"]);
  });

  test("the subagent page lists the opened subagent followed by its whole tool history", () => {
    expect(listedNames("subagent")).toEqual(["task", "s-read", "s-run"]);
  });
});

test("child calls of a subagent hang under it as a tree with their start times", () => {
  activityStore.clear();
  activityStore.begin({ id: "s", toolName: "task", args: { title: "Map parser" }, cwd: "/tmp", startedAt: 1_000 });
  activityStore.update("s", {
    ...NO_TOOL_RESULT_FIELDS,
    text: "",
    status: { state: "absent" },
    sub: [subCall("first", "read", 2_000), subCall("last", "run", 3_000)],
  });
  const rows = buildInspectorRows({ page: "tools", expandedTasks: new Set(["s"]), openedSubagent: { kind: "none" } });

  const lines = renderToolList({
    rows,
    width: 120,
    height: 3,
    scroll: 0,
    selected: 0,
    expandedTasks: new Set(["s"]),
    theme: plainTheme,
  });

  expect(lines[0]).toContain(`SUBAGENT TASK  ${formatTime(1_000)}`);
  expect(lines[1]).toContain(`\u251c\u2500 READ  ${formatTime(2_000)}`);
  expect(lines[2]).toContain(`\u2514\u2500 RUN  ${formatTime(3_000)}`);
});

describe("subagent list", () => {
  beforeEach(() => activityStore.clear());

  test("each subagent row shows status, time, context against the limit, model, and reasoning without dots", () => {
    const lines = renderSubagentList({
      rows: [recordedSubagent()],
      width: 120,
      height: 5,
      scroll: 0,
      selection: { kind: "none" },
      theme: plainTheme,
    });
    const text = lines.join("\n");

    expect(lines[0]).toContain("1 subagents  1 running  42k tokens spent");
    expect(lines[1]).toMatch(/^# +STATUS +TIME +CONTEXT +SPENT +MODEL +REASONING/);
    expect(lines[2]).toMatch(/^01 +running +1m 0[5-6]s +30k\/200k \(15%\) +42k +Sample model +high/);
    expect(text).not.toContain("\u00b7");
    expect(text).not.toContain("\u2014");
  });
});
