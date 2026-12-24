import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { EMPTY } from "../tool-rendering/tool-box.ts";
import { type ToolCancellation, toToolCancellation } from "../tools/tool-process.ts";
import { toValueState } from "../values/value-state.ts";
import { renderSubagentCard } from "./card/subagent-card.ts";
import { TASK_TOOL_NAME } from "./roles/task-roles.ts";
import { type SubagentProgressListener, type SubagentRegistry, subagentRegistry } from "./subagent-registry.ts";
import { readTaskProgress, type TaskProgress, type TaskProgressLookup } from "./tasks/task-progress.ts";
import { TaskParams, type TaskRequest, toTaskRequest } from "./tasks/task-request.ts";
import { formatTaskErrorResult, formatTaskResult, type TaskResult } from "./tasks/task-result.ts";
import { createFailedTaskProgress } from "./tasks/track-task-progress.ts";

const TASK_TOOL_DESCRIPTION = [
  "Run an isolated subagent with a mission, optional role, context, model, reasoning, tools, and skills.",
  "Explore and verify roles stay read-only, and implementation workers run one at a time.",
  "Reports progress and a structured result.",
].join(" ");

const TASK_PROMPT_GUIDELINES = [
  "Use task for bounded independent work. Give it a short title and one specific mission.",
  "Choose explore, implement, or verify when the mission fits that role. Omit role to keep generic task behavior.",
  "Specify only the context, tools, and skills the subagent needs. It does not inherit this conversation.",
  "List exact verificationCommands for implement or verify workers that need to run checks.",
  "Call task multiple times in one response for independent work. Implement workers share one slot.",
];

const TASK_TOOL_LABEL = "Subagent";
const TASK_PROMPT_SNIPPET = "Delegate a bounded mission to a subagent with a selected role";

interface TaskCallOutcome {
  readonly text: string;
  readonly details: TaskResult | TaskProgress;
}

interface ExecuteTaskCallInput {
  readonly registry: SubagentRegistry;
  readonly request: TaskRequest;
  readonly ctx: ExtensionContext;
  readonly cancellation: ToolCancellation;
  readonly onProgress: SubagentProgressListener;
}

function cancelOnAbort(cancellation: ToolCancellation, registry: SubagentRegistry, id: string): () => void {
  switch (cancellation.kind) {
    case "uncancellable":
      return () => {};
    case "abortable": {
      const { signal } = cancellation;
      const abort = () => {
        registry.cancel(id);
      };
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();

      return () => signal.removeEventListener("abort", abort);
    }
    default:
      return cancellation satisfies never;
  }
}

async function executeTaskCall(input: ExecuteTaskCallInput): Promise<TaskCallOutcome> {
  const { registry, request, ctx, cancellation, onProgress } = input;
  let latest: TaskProgressLookup = { found: false };
  const handle = registry.create(request, ctx, (progress) => {
    latest = { found: true, progress };
    onProgress(progress);
  });
  const stopWatching = cancelOnAbort(cancellation, registry, handle.id);

  try {
    const taskResult = await handle.result;
    return { text: formatTaskResult(taskResult), details: taskResult };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const failedProgress = createFailedTaskProgress(latest, handle.id, request);
    return { text: formatTaskErrorResult(failedProgress.id, request.title, message), details: failedProgress };
  } finally {
    stopWatching();
  }
}

export function registerTaskTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: TASK_TOOL_NAME,
    label: TASK_TOOL_LABEL,
    description: TASK_TOOL_DESCRIPTION,
    promptSnippet: TASK_PROMPT_SNIPPET,
    promptGuidelines: TASK_PROMPT_GUIDELINES,
    parameters: TaskParams,
    executionMode: "parallel",
    renderShell: "self",
    renderCall(args, theme, context) {
      const isPreparingCall = context.isPartial && !context.executionStarted;
      if (!isPreparingCall) return EMPTY;

      return renderSubagentCard({
        theme,
        toolCallId: context.toolCallId,
        title: args.title,
        progressLookup: { found: false },
        lastComponent: toValueState(context.lastComponent),
      });
    },
    renderResult(toolResult, _options, theme, context) {
      return renderSubagentCard({
        theme,
        toolCallId: context.toolCallId,
        title: context.args.title,
        progressLookup: readTaskProgress(toolResult.details),
        lastComponent: toValueState(context.lastComponent),
      });
    },
    async execute(_toolCallId, params, signal, onUpdate, ctx) {
      const outcome = await executeTaskCall({
        registry: subagentRegistry,
        request: toTaskRequest(params),
        ctx,
        cancellation: toToolCancellation(signal),
        onProgress: (progress) => {
          if (onUpdate === undefined) return;
          onUpdate({ content: [{ type: "text", text: progress.currentTask }], details: progress });
        },
      });

      return { content: [{ type: "text", text: outcome.text }], details: outcome.details };
    },
  });
}
