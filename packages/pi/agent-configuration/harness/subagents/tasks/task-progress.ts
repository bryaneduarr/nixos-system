import { type Static, type TSchema, Type } from "typebox";
import { Value } from "typebox/value";
import {
  readSubActivity,
  readSubagentModel,
  readSubagentUsage,
  type SubagentModel,
  type SubToolActivity,
  type ToolActivityUsage,
} from "../../activity/parsing/subagent-metadata.ts";
import { readNonEmptyStringState, type ValueState } from "../../values/value-state.ts";
import { TASK_ROLES, type TaskRole } from "../roles/task-roles.ts";

const LegacyTaskProgressSchema = Type.Object({
  id: Type.String(),
  title: Type.String(),
  role: Type.Enum(TASK_ROLES, { type: "string" }),
  tools: Type.Array(Type.String()),
  verificationCommands: Type.Array(Type.String()),
  currentTask: Type.String(),
  status: Type.Union([
    Type.Literal("running"),
    Type.Literal("success"),
    Type.Literal("error"),
    Type.Literal("cancelled"),
  ]),
  model: Type.Optional(Type.Unknown()),
  thinkingLevel: Type.Optional(Type.Unknown()),
  usage: Type.Optional(Type.Unknown()),
});

type LegacyTaskProgress = Static<typeof LegacyTaskProgressSchema>;

export type TaskStatus = "running" | "success" | "error" | "cancelled";

export interface TaskProgress {
  readonly id: string;
  readonly title: string;
  readonly role: TaskRole;
  readonly tools: readonly string[];
  readonly verificationCommands: readonly string[];
  currentTask: string;
  status: TaskStatus;
  readonly model: ValueState<SubagentModel>;
  readonly thinkingLevel: ValueState<string>;
  activity: readonly SubToolActivity[];
  usage: ToolActivityUsage;
}

export type TaskProgressLookup = { readonly found: true; readonly progress: TaskProgress } | { readonly found: false };

function valueStateSchema<T extends TSchema>(valueSchema: T) {
  return Type.Union([
    Type.Object({ state: Type.Literal("present"), value: valueSchema }),
    Type.Object({ state: Type.Literal("absent") }),
  ]);
}

function convertLegacyTaskProgress(details: LegacyTaskProgress): TaskProgress {
  return {
    id: details.id,
    title: details.title,
    role: details.role,
    tools: [...details.tools],
    verificationCommands: [...details.verificationCommands],
    currentTask: details.currentTask,
    status: details.status,
    model: readSubagentModel(details.model),
    thinkingLevel: readNonEmptyStringState(details.thinkingLevel),
    activity: readSubActivity(details),
    usage: readSubagentUsage(details),
  };
}

export function readTaskProgress(details: unknown): TaskProgressLookup {
  if (Value.Check(TaskProgressSchema, details)) return { found: true, progress: details };
  if (!Value.Check(LegacyTaskProgressSchema, details)) return { found: false };

  return { found: true, progress: convertLegacyTaskProgress(details) };
}

const SubagentModelSchema = Type.Object({
  provider: Type.String(),
  id: Type.String(),
  name: valueStateSchema(Type.String()),
  reasoning: valueStateSchema(Type.Boolean()),
  contextWindow: valueStateSchema(Type.Number()),
});

const SubagentUsageSchema = Type.Object({
  inputTokens: Type.Number(),
  outputTokens: Type.Number(),
  cacheReadTokens: Type.Number(),
  cacheWriteTokens: Type.Number(),
  reasoningTokens: Type.Number(),
  totalTokens: Type.Number(),
  contextTokens: valueStateSchema(Type.Number()),
  maxContextTokens: valueStateSchema(Type.Number()),
});

const ToolActivityUsageSchema = Type.Union([
  Type.Object({ usageState: Type.Literal("reported"), usage: SubagentUsageSchema }),
  Type.Object({ usageState: Type.Literal("unreported") }),
]);

const SubToolActivitySchema = Type.Object({
  id: Type.String(),
  toolName: Type.String(),
  args: Type.Record(Type.String(), Type.Unknown()),
  status: Type.Union([Type.Literal("running"), Type.Literal("success"), Type.Literal("error")]),
  text: Type.String(),
  startedAt: Type.Number(),
  endedAt: valueStateSchema(Type.Number()),
});

const TaskProgressSchema = Type.Object({
  id: Type.String(),
  title: Type.String(),
  role: Type.Enum(TASK_ROLES, { type: "string" }),
  tools: Type.Array(Type.String()),
  verificationCommands: Type.Array(Type.String()),
  currentTask: Type.String(),
  status: Type.Union([
    Type.Literal("running"),
    Type.Literal("success"),
    Type.Literal("error"),
    Type.Literal("cancelled"),
  ]),
  model: valueStateSchema(SubagentModelSchema),
  thinkingLevel: valueStateSchema(Type.String()),
  activity: Type.Array(SubToolActivitySchema),
  usage: ToolActivityUsageSchema,
});
