import type { ExtensionAPI, ExtensionContext, ToolExecutionStartEvent } from "@earendil-works/pi-coding-agent";
import { inspectRequestStore } from "../../inspector/inspect-request.ts";
import { INSPECT_SHORTCUT, openInspector } from "../../inspector/inspector-overlay.ts";
import { BACKEND_TOOL_NAMES } from "../../tools/backend-tools.ts";
import { isRecord } from "../../values/value-state.ts";
import { activityStore } from "../activity-store.ts";
import { readRendererResult, readToolResultStatus } from "../parsing/tool-result-fields.ts";

export function installActivityInspectorEvents(pi: ExtensionAPI, touch: (ctx: ExtensionContext) => void): void {
  inspectRequestStore.setOpener((ctx, selection) => {
    void openInspector(ctx, selection);
  });

  pi.registerShortcut(INSPECT_SHORTCUT, {
    description: "Inspect harness tool activity",
    handler: async (ctx) => {
      touch(ctx);
      await openInspector(ctx, { kind: "latest" });
    },
  });

  pi.registerCommand("activity", {
    description: "Inspect agent thinking, tool calls, source read, results, and delegation",
    handler: async (_args, ctx) => {
      touch(ctx);
      await openInspector(ctx, { kind: "latest" });
    },
  });
}

function isHiddenBackendCall(event: Pick<ToolExecutionStartEvent, "toolName" | "parentToolCallId">): boolean {
  return event.parentToolCallId !== undefined && BACKEND_TOOL_NAMES.has(event.toolName);
}

export function installToolActivityEvents(
  pi: ExtensionAPI,
  touch: (ctx: ExtensionContext) => void,
  publish: (ctx: ExtensionContext) => void,
): void {
  pi.on("tool_execution_start", (event, ctx) => {
    if (isHiddenBackendCall(event)) return;
    touch(ctx);
    activityStore.setPhase("working");
    activityStore.begin({
      id: event.toolCallId,
      toolName: event.toolName,
      args: isRecord(event.args) ? event.args : {},
      cwd: ctx.cwd,
      startedAt: Date.now(),
    });
    publish(ctx);
  });

  pi.on("tool_execution_update", (event, ctx) => {
    if (isHiddenBackendCall(event)) return;
    touch(ctx);
    const partial = readRendererResult(event.partialResult);
    activityStore.update(event.toolCallId, {
      ...partial.fields,
      text: partial.text,
      status: { state: "present", value: "running" },
    });
  });

  pi.on("tool_execution_end", (event, ctx) => {
    if (isHiddenBackendCall(event)) return;
    touch(ctx);
    const result = readRendererResult(event.result);
    activityStore.finish(event.toolCallId, {
      ...result.fields,
      text: result.text,
      status: readToolResultStatus({
        toolName: event.toolName,
        text: result.text,
        isError: event.isError,
        taskFailed: result.taskFailed,
      }),
      endedAt: Date.now(),
    });
    publish(ctx);
  });
}
