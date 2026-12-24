import { beforeEach, describe, expect, test } from "bun:test";
import { activityStore } from "../../activity/activity-store.ts";
import { NO_TOOL_RESULT_FIELDS } from "../../activity/tool-activity.ts";
import type { SplitViewFocus } from "../../split-view/split-view-layout.ts";
import { handleInspectorKey } from "./handle-inspector-input.ts";
import type { InspectorInput } from "./inspector-input.ts";
import { createInspectorNavigation, type InspectorPage } from "./inspector-navigation.ts";

function createStubbedInspectorInput(
  page: InspectorPage,
  focus: SplitViewFocus,
  switchedPages: InspectorPage[],
): InspectorInput {
  return {
    page,
    focus,
    footerY: 0,
    layout: { kind: "none" },
    subagentScroll: 0,
    listScroll: 0,
    close: () => {},
    switchPage: (destination) => {
      switchedPages.push(destination);
    },
    switchFocus: () => {},
    focusDetail: () => {},
    openSubagent: () => {
      switchedPages.push("subagent");
    },
    collapse: () => false,
    copy: () => {},
    toggleArtifact: () => {},
    pageSize: () => 10,
    step: () => {},
    jump: () => {},
    subagentEntries: () => [],
    selectSubagent: () => {},
    select: () => {},
  };
}

describe("create inspector navigation", () => {
  beforeEach(() => activityStore.clear());

  describe("inspector navigation", () => {
    test("starts with subagents collapsed and follows the selected tool and its child calls", () => {
      const navigation = createInspectorNavigation({
        bodyHeight: () => 20,
        detailLength: () => 0,
        changed: () => {},
      });
      activityStore.begin({ id: "task-1", toolName: "task", args: {}, cwd: "/tmp", startedAt: 0 });
      activityStore.update("task-1", {
        ...NO_TOOL_RESULT_FIELDS,
        text: "",
        status: { state: "absent" },
        sub: [
          {
            id: "read-1",
            toolName: "read",
            args: {},
            status: "success",
            text: "ok",
            startedAt: 1,
            endedAt: { state: "absent" },
          },
        ],
      });
      navigation.syncSelection(navigation.buildRows());
      expect(navigation.buildRows().map((row) => row.entry.id)).toEqual(["task-1"]);
      expect(navigation.selection).toEqual({ kind: "row", id: "task-1" });
      expect(navigation.adjustSubagentCollapse("right")).toBe(true);
      expect(navigation.buildRows().map((row) => (row.level === "sub" ? row.sub.id : row.entry.id))).toEqual([
        "task-1",
        "read-1",
      ]);
      expect(navigation.selection).toEqual({ kind: "row", id: "task-1::read-1" });
      expect(navigation.adjustSubagentCollapse("left")).toBe(true);
      expect(navigation.selection).toEqual({ kind: "row", id: "task-1" });
      expect(navigation.buildRows().map((row) => row.entry.id)).toEqual(["task-1"]);
    });

    test("bounds scrolling to the detail viewport", () => {
      const navigation = createInspectorNavigation({
        bodyHeight: () => 20,
        detailLength: () => 30,
        changed: () => {},
      });
      navigation.focus = "detail";
      navigation.detailViewportHeight = 10;
      navigation.step(100);
      expect(navigation.detailScroll).toBe(20);
      navigation.jump("start");
      expect(navigation.detailScroll).toBe(0);
    });
  });
});

test("number keys open the tools, subagents, and history pages", () => {
  const switchedPages: InspectorPage[] = [];
  const inspector = createStubbedInspectorInput("tools", "list", switchedPages);

  for (const key of ["1", "2", "3"]) handleInspectorKey(key, inspector);

  expect(switchedPages).toEqual(["tools", "subagents", "history"]);
});

test("ctrl+d and ctrl+u move half a page down and up", () => {
  const steps: number[] = [];
  const inspector = { ...createStubbedInspectorInput("tools", "list", []), step: (delta: number) => steps.push(delta) };

  handleInspectorKey("\x04", inspector);
  handleInspectorKey("\x15", inspector);

  expect(steps).toEqual([5, -5]);
});

test("right opens the selected subagent and left from its list returns to the subagents", () => {
  const switchedPages: InspectorPage[] = [];

  handleInspectorKey("l", createStubbedInspectorInput("subagents", "list", switchedPages));
  handleInspectorKey("h", createStubbedInspectorInput("subagent", "list", switchedPages));
  handleInspectorKey("h", createStubbedInspectorInput("subagent", "detail", switchedPages));

  expect(switchedPages).toEqual(["subagent", "subagents"]);
});

test("enter opens a subagent from the subagents and tools pages and nowhere else", () => {
  const switchedPages: InspectorPage[] = [];

  for (const page of ["subagents", "tools", "history", "subagent"] as const) {
    handleInspectorKey("\r", createStubbedInspectorInput(page, "list", switchedPages));
  }

  expect(switchedPages).toEqual(["subagent", "subagent"]);
});
