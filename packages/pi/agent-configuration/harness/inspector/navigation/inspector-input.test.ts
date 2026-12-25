import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { activityStore } from "../../activity/activity-store.ts";
import { NO_TOOL_RESULT_FIELDS } from "../../activity/tool-activity.ts";
import { toggleArtifact } from "./inspector-input.ts";
import { createInspectorNavigation } from "./inspector-navigation.ts";

const workspace = await mkdtemp(join(tmpdir(), "inspector-input-"));
await writeFile(join(workspace, "run.log"), "full output");

function finishRun(id: string, text: string): void {
  activityStore.begin({ id, toolName: "run", args: {}, cwd: workspace, startedAt: 0 });
  activityStore.finish(id, { ...NO_TOOL_RESULT_FIELDS, text, status: "success", endedAt: 1 });
}

function createNavigation() {
  const navigation = createInspectorNavigation({ bodyHeight: () => 20, detailLength: () => 0, changed: () => {} });
  navigation.select("saved");
  return navigation;
}

beforeEach(() => {
  activityStore.clear();
  finishRun("saved", "Full output:\nrun.log");
  finishRun("other", "exit: 0");
});

afterAll(async () => {
  activityStore.clear();
  await rm(workspace, { recursive: true, force: true });
});

test("the artifact of the selected call opens", async () => {
  const navigation = createNavigation();
  await toggleArtifact(navigation);
  expect(navigation.artifact).toEqual({ kind: "loaded", text: "full output" });
});

test("an artifact that loads after the selection moved is not shown under the new row", async () => {
  const navigation = createNavigation();
  const loading = toggleArtifact(navigation);
  navigation.select("other");
  await loading;
  expect(navigation.artifact).toEqual({ kind: "tool-result" });
});
