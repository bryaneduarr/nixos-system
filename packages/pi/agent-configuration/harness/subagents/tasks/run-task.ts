import type { AgentSession, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { toValueState } from "../../values/value-state.ts";
import { createApprovedCommandTool } from "../roles/approved-command.ts";
import { APPROVED_COMMAND_TOOL, resolveTaskRole } from "../roles/task-roles.ts";
import { buildTaskSystemPrompt, composeTaskSystemPrompt } from "../roles/task-system-prompt.ts";
import type { SubagentProgressListener } from "../subagent-registry.ts";
import {
  ABORTED_STOP_REASON,
  ERROR_STOP_REASON,
  finalAssistantText,
  readAssistantOutcome,
  usageFromMessages,
} from "./assistant-outcome.ts";
import type { TaskProgress, TaskStatus } from "./task-progress.ts";
import {
  createTaskModelRuntime,
  DEFAULT_TASK_REASONING_LEVEL,
  describeTaskModel,
  resolveTaskModel,
  type TaskRequest,
} from "./task-request.ts";
import { parseTaskOutput, type TaskResult } from "./task-result.ts";
import {
  createTaskResourceLoader,
  createTaskSession,
  type PromptTaskOutcome,
  promptTaskSession,
} from "./task-session.ts";
import {
  COMPLETED_TASK_LABEL,
  createTaskProgress,
  readContextTokens,
  STOPPED_TASK_LABEL,
  TIMED_OUT_ERROR_MESSAGE,
  trackTaskProgress,
} from "./track-task-progress.ts";

interface RunTaskInput {
  readonly id: string;
  readonly request: TaskRequest;
  readonly ctx: ExtensionContext;
  readonly signal: AbortSignal;
  readonly onProgress: SubagentProgressListener;
}

interface TaskOutcomeInput {
  readonly messages: AgentSession["messages"];
  readonly promptOutcome: PromptTaskOutcome;
  readonly isAbortRequested: boolean;
}

function taskPrompt(request: TaskRequest): string {
  const contextBlock =
    request.context.state === "present" && request.context.value ? `Context:\n${request.context.value}\n\n` : "";
  return `${contextBlock}Mission:\n${request.mission}`;
}

function taskStatusOf(wasCancelled: boolean, failed: boolean): TaskStatus {
  if (wasCancelled) return "cancelled";

  return failed ? "error" : "success";
}

export function readTaskOutcome(input: TaskOutcomeInput) {
  const { messages, promptOutcome, isAbortRequested } = input;
  const output = finalAssistantText(messages);
  const parsedOutput = parseTaskOutput(output);
  const assistant = readAssistantOutcome(messages);
  const { promptError } = promptOutcome;
  const promptErrors = promptError.state === "present" && promptError.value !== "" ? [promptError.value] : [];

  const isStoppedByAbort =
    assistant.stopReason.state === "present" && assistant.stopReason.value === ABORTED_STOP_REASON;
  const wasCancelled = isAbortRequested || promptOutcome.timedOut || isStoppedByAbort;
  const hasPromptError = promptErrors.length > 0;
  const hasErrorStopReason =
    assistant.stopReason.state === "present" && assistant.stopReason.value === ERROR_STOP_REASON;
  const hasNoOutput = output === "";
  const failed = hasPromptError || hasErrorStopReason || hasNoOutput;

  const errors = [
    ...parsedOutput.errors,
    ...(promptOutcome.timedOut ? [TIMED_OUT_ERROR_MESSAGE] : []),
    ...promptErrors,
    ...(assistant.errorMessage.state === "present" ? [assistant.errorMessage.value] : []),
  ];

  return { status: taskStatusOf(wasCancelled, failed), report: { ...parsedOutput, errors } };
}

export async function runTask(input: RunTaskInput): Promise<TaskResult> {
  const { id, request, ctx, signal, onProgress } = input;
  const resolvedRole = resolveTaskRole(request);
  const runtime = await createTaskModelRuntime(ctx);
  const model = resolveTaskModel({
    runtime,
    requestedModel: request.model,
    currentModel: toValueState(ctx.model),
  });
  const resourceLoader = await createTaskResourceLoader({
    cwd: ctx.cwd,
    systemPrompt: composeTaskSystemPrompt({
      provider: model.provider,
      parentPrompt: ctx.getSystemPrompt(),
      rolePrompt: buildTaskSystemPrompt(resolvedRole),
    }),
    skillNames: request.skills.state === "present" ? request.skills.value : [],
  });
  const customTools = resolvedRole.tools.includes(APPROVED_COMMAND_TOOL)
    ? [createApprovedCommandTool(resolvedRole.verificationCommands)]
    : [];
  const session = await createTaskSession({
    cwd: ctx.cwd,
    model,
    runtime,
    thinkingLevel:
      request.reasoning.state === "present"
        ? request.reasoning.value
        : (ctx.thinkingLevel ?? DEFAULT_TASK_REASONING_LEVEL),
    tools: resolvedRole.tools,
    customTools,
    resourceLoader,
  });

  const progress: TaskProgress = {
    ...createTaskProgress(id, request.title, resolvedRole),
    model: { state: "present", value: describeTaskModel(model) },
    thinkingLevel: toValueState(session.thinkingLevel),
  };
  const publish = () => onProgress({ ...progress, activity: [...progress.activity] });
  const unsubscribe = trackTaskProgress({ session, progress, publish });
  publish();

  try {
    const promptOutcome = await promptTaskSession({
      session,
      prompt: taskPrompt(request),
      signal,
      timeoutMs: request.timeoutMs,
    });

    progress.usage = {
      usageState: "reported",
      usage: usageFromMessages(session.messages, readContextTokens(session)),
    };
    const outcome = readTaskOutcome({ messages: session.messages, promptOutcome, isAbortRequested: signal.aborted });
    progress.status = outcome.status;
    progress.currentTask = progress.status === "success" ? COMPLETED_TASK_LABEL : STOPPED_TASK_LABEL;
    publish();

    return { ...progress, ...outcome.report };
  } finally {
    unsubscribe();
    session.dispose();
  }
}
