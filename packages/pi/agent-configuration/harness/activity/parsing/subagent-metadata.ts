import { type Static, Type } from "typebox";
import { Value } from "typebox/value";
import {
  isRecord,
  readBooleanState,
  readNonEmptyStringState,
  readNonNegativeNumber,
  readNonNegativeNumberState,
  readStringState,
  type ValueState,
} from "../../values/value-state.ts";
import type { ActivityStatus } from "../tool-activity.ts";

const SubToolActivityRecordSchema = Type.Object({
  id: Type.String(),
  toolName: Type.String(),
  args: Type.Record(Type.String(), Type.Unknown()),
  status: Type.Union([Type.Literal("running"), Type.Literal("success"), Type.Literal("error")]),
  text: Type.String(),
  startedAt: Type.Number(),
  endedAt: Type.Optional(Type.Number()),
});

type SubToolActivityRecord = Static<typeof SubToolActivityRecordSchema>;

export interface SubToolActivity {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  status: ActivityStatus;
  text: string;
  startedAt: number;
  endedAt: ValueState<number>;
}

export interface SubagentModel {
  readonly provider: string;
  readonly id: string;
  readonly name: ValueState<string>;
  readonly reasoning: ValueState<boolean>;
  readonly contextWindow: ValueState<number>;
}

export interface SubagentMetadata {
  readonly model: ValueState<SubagentModel>;
  readonly thinkingLevel: ValueState<string>;
}

export interface SubagentUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  contextTokens: ValueState<number>;
  maxContextTokens: ValueState<number>;
}

export type ToolActivityUsage =
  | { readonly usageState: "reported"; readonly usage: SubagentUsage }
  | { readonly usageState: "unreported" };

function toSubToolActivity(record: SubToolActivityRecord): SubToolActivity {
  return {
    id: record.id,
    toolName: record.toolName,
    args: record.args,
    status: record.status,
    text: record.text,
    startedAt: record.startedAt,
    endedAt: record.endedAt === undefined ? { state: "absent" } : { state: "present", value: record.endedAt },
  };
}

export function readSubActivity(details: unknown): SubToolActivity[] {
  if (!isRecord(details) || !Array.isArray(details.activity)) return [];
  return details.activity.flatMap((rawActivity: unknown) => {
    if (!Value.Check(SubToolActivityRecordSchema, rawActivity)) return [];
    return [toSubToolActivity(rawActivity)];
  });
}

export function readSubagentModel(value: unknown): ValueState<SubagentModel> {
  if (!isRecord(value)) return { state: "absent" };
  const provider = value.provider;
  const id = value.id;
  if (typeof provider !== "string" || typeof id !== "string") return { state: "absent" };
  return {
    state: "present",
    value: {
      provider,
      id,
      name: readStringState(value.name),
      reasoning: readBooleanState(value.reasoning),
      contextWindow: readNonNegativeNumberState(value.contextWindow),
    },
  };
}

export function readSubagentMetadata(details: unknown): SubagentMetadata {
  const fields = isRecord(details) ? details : {};
  return {
    model: readSubagentModel(fields.model),
    thinkingLevel: readNonEmptyStringState(fields.thinkingLevel),
  };
}

function isPositiveNumber(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function readSubagentUsage(details: unknown): ToolActivityUsage {
  if (!isRecord(details) || !isRecord(details.usage)) return { usageState: "unreported" };
  const usage = details.usage;
  const hasUsage = Object.values(usage).some(isPositiveNumber);
  if (!hasUsage) return { usageState: "unreported" };
  const inputTokens = readNonNegativeNumber(usage.inputTokens ?? usage.input);
  const outputTokens = readNonNegativeNumber(usage.outputTokens ?? usage.output);
  const cacheReadTokens = readNonNegativeNumber(usage.cacheReadTokens ?? usage.cacheRead);
  const cacheWriteTokens = readNonNegativeNumber(usage.cacheWriteTokens ?? usage.cacheWrite);
  const reasoningTokens = readNonNegativeNumber(usage.reasoningTokens ?? usage.reasoning);
  const reportedTotal = readNonNegativeNumber(usage.totalTokens);
  const reported: SubagentUsage = {
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    reasoningTokens,
    totalTokens: reportedTotal || inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens,
    contextTokens: readNonNegativeNumberState(usage.contextTokens),
    maxContextTokens: readNonNegativeNumberState(usage.maxContextTokens),
  };
  return { usageState: "reported", usage: reported };
}
