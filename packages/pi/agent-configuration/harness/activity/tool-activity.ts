import type { TaskProgress } from "../subagents/tasks/task-progress.ts";
import type { ValueState } from "../values/value-state.ts";
import { activityStore } from "./activity-store.ts";
import type { SubagentModel, SubToolActivity, ToolActivityUsage } from "./parsing/subagent-metadata.ts";
import type { ArtifactPathLookup, ToolResultFields } from "./parsing/tool-result-fields.ts";

export const MESSAGE_ACTIVITY_NAME = "message";
export const UPDATE_ACTIVITY_NAME = "update";
export const THINKING_ACTIVITY_NAME = "thinking";
export const REPLY_ACTIVITY_NAME = "reply";
export const TOKENS_ACTIVITY_NAME = "tokens";
export const API_ERROR_ACTIVITY_NAME = "api error";
export const WARNING_ACTIVITY_NAME = "warning";

export const NO_TOOL_RESULT_FIELDS: ToolResultFields = {
  details: { state: "absent" },
  sub: [],
  usage: { usageState: "unreported" },
  model: { state: "absent" },
  thinkingLevel: { state: "absent" },
};

interface ActivityBeginInput {
  readonly id: string;
  readonly toolName: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly cwd: string;
  readonly startedAt: number;
}

export type ActivityStatus = "running" | "success" | "error";

export interface ActivityFinishPatch extends ToolResultFields {
  readonly text: string;
  readonly status: ActivityStatus;
  readonly endedAt: number;
}

export type ActivityListener = () => void;

export type AgentActivityPhase = "idle" | "thinking" | "working" | "responding";

interface AssistantTextPatch {
  readonly thinking: string;
  readonly thinkingRedacted: boolean;
  readonly response: string;
  readonly updatedAt: number;
}

export interface AgentActivity {
  readonly phase: AgentActivityPhase;
  readonly thinking: string;
  readonly thinkingRedacted: boolean;
  readonly response: string;
  readonly updatedAt: number;
}

export interface ToolActivity {
  readonly id: string;
  readonly toolName: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly status: ActivityStatus;
  readonly usage: ToolActivityUsage;
  readonly model: ValueState<SubagentModel>;
  readonly thinkingLevel: ValueState<string>;
  readonly text: string;
  readonly details: ValueState<TaskProgress>;
  readonly cwd: string;
  readonly startedAt: number;
  readonly endedAt: ValueState<number>;
  readonly artifactPath: ArtifactPathLookup;
  readonly sub: readonly SubToolActivity[];
}

export interface ActivityUpdatePatch extends ToolResultFields {
  readonly text: string;
  readonly status: ValueState<ActivityStatus>;
}

export type ToolActivityLookup = { readonly found: true; readonly entry: ToolActivity } | { readonly found: false };

export interface ActivityStore {
  clear(): void;
  setPhase(phase: AgentActivityPhase): void;
  setAssistantText(patch: AssistantTextPatch): void;
  currentAgent(): AgentActivity;
  begin(input: ActivityBeginInput): ToolActivity;
  update(id: string, patch: ActivityUpdatePatch): void;
  finish(id: string, patch: ActivityFinishPatch): void;
  lookup(id: string): ToolActivityLookup;
  all(): readonly ToolActivity[];
  subscribe(listener: ActivityListener): () => void;
}

export interface AssistantActivitySnapshot {
  readonly thinking: string;
  readonly thinkingRedacted: boolean;
  readonly response: string;
  readonly hasToolCall: boolean;
}

export function readToolActivity(toolCall: ValueState<string>): ToolActivityLookup {
  if (toolCall.state === "absent") return { found: false };
  return activityStore.lookup(toolCall.value);
}
