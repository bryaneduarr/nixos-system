import type { AgentSession, ToolExecutionEndEvent, ToolExecutionStartEvent } from "@earendil-works/pi-coding-agent";
import { isRecord, type ValueState } from "../../values/value-state.ts";
import { type ResolvedTaskRole, TASK_TOOL_NAME } from "../roles/task-roles.ts";
import { textContent, usageFromMessages } from "./assistant-outcome.ts";
import type { TaskProgress, TaskProgressLookup } from "./task-progress.ts";
import type { TaskRequest } from "./task-request.ts";

export const STARTING_TASK_LABEL = "Starting";
export const STOPPED_TASK_LABEL = "Stopped";
export const COMPLETED_TASK_LABEL = "Completed";
const WRITING_RESULT_TASK_LABEL = "Writing result";
export const TIMED_OUT_ERROR_MESSAGE = "Timed out";

interface TrackTaskProgressInput {
  readonly session: AgentSession;
  readonly progress: TaskProgress;
  readonly publish: () => void;
}

export function createFailedTaskProgress(
  lookup: TaskProgressLookup,
  handleId: string,
  request: TaskRequest,
): TaskProgress {
  if (lookup.found) {
    return { ...lookup.progress, currentTask: STOPPED_TASK_LABEL, status: "error" };
  }

  return {
    id: handleId,
    title: request.title,
    role: request.role.state === "present" ? request.role.value : TASK_TOOL_NAME,
    tools: [...(request.tools.state === "present" ? request.tools.value : [])],
    verificationCommands: [
      ...(request.verificationCommands.state === "present" ? request.verificationCommands.value : []),
    ],
    currentTask: STOPPED_TASK_LABEL,
    status: "error",
    model: { state: "absent" },
    thinkingLevel: { state: "absent" },
    activity: [],
    usage: { usageState: "unreported" },
  };
}

export function createTaskProgress(id: string, title: string, resolvedRole: ResolvedTaskRole): TaskProgress {
  return {
    id,
    title,
    role: resolvedRole.role,
    tools: [...resolvedRole.tools],
    verificationCommands: [...resolvedRole.verificationCommands],
    currentTask: STARTING_TASK_LABEL,
    status: "running",
    model: { state: "absent" },
    thinkingLevel: { state: "absent" },
    activity: [],
    usage: { usageState: "unreported" },
  };
}

function describeToolActivity(toolName: string, args: Record<string, unknown>): string {
  const stringArguments = Object.values(args).filter((argument): argument is string => typeof argument === "string");

  return [toolName, ...stringArguments.slice(0, 1)].join(" ").trim();
}

export function readContextTokens(session: AgentSession): ValueState<number> {
  const usage = session.getContextUsage();
  if (usage === undefined) return { state: "absent" };

  const tokens = usage.tokens;
  if (typeof tokens !== "number" || !Number.isFinite(tokens)) return { state: "absent" };

  return { state: "present", value: tokens };
}

function startToolCall(input: TrackTaskProgressInput, event: ToolExecutionStartEvent): void {
  const { progress, publish } = input;
  const args = isRecord(event.args) ? event.args : {};
  progress.currentTask = describeToolActivity(event.toolName, args);
  progress.activity = [
    ...progress.activity,
    {
      id: event.toolCallId,
      toolName: event.toolName,
      args,
      status: "running",
      text: "",
      startedAt: Date.now(),
      endedAt: { state: "absent" },
    },
  ];
  publish();
}

function finishToolCall(input: TrackTaskProgressInput, event: ToolExecutionEndEvent): void {
  const { progress, publish } = input;
  const matchingCall = progress.activity.find((toolCall) => toolCall.id === event.toolCallId);
  if (matchingCall) {
    matchingCall.status = event.isError ? "error" : "success";
    matchingCall.text = textContent(isRecord(event.result) ? event.result.content : undefined);
    matchingCall.endedAt = { state: "present", value: Date.now() };
  }

  const runningCall = progress.activity.findLast((toolCall) => toolCall.status === "running");
  progress.currentTask = runningCall
    ? describeToolActivity(runningCall.toolName, runningCall.args)
    : WRITING_RESULT_TASK_LABEL;
  publish();
}

function recordAssistantUsage(input: TrackTaskProgressInput): void {
  const { session, progress, publish } = input;
  progress.usage = {
    usageState: "reported",
    usage: usageFromMessages(session.messages, readContextTokens(session)),
  };
  publish();
}

export function trackTaskProgress(input: TrackTaskProgressInput): () => void {
  return input.session.subscribe((event) => {
    if (event.type === "tool_execution_start") startToolCall(input, event);
    if (event.type === "tool_execution_end") finishToolCall(input, event);
    if (event.type === "message_end" && event.message.role === "assistant") recordAssistantUsage(input);
  });
}
