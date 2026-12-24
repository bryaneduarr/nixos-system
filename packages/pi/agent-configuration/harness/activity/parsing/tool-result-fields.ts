import { Type } from "typebox";
import { Value } from "typebox/value";
import { TASK_TOOL_NAME } from "../../subagents/roles/task-roles.ts";
import { readTaskProgress, type TaskProgress } from "../../subagents/tasks/task-progress.ts";
import { taskResultFailed } from "../../subagents/tasks/task-result.ts";
import { resultFailed } from "../../tool-rendering/result-presentation.ts";
import { isHarnessTool } from "../../tools/harness-tools.ts";
import { extractText } from "../../tools/tool-result.ts";
import type { ValueState } from "../../values/value-state.ts";
import type { ActivityStatus } from "../tool-activity.ts";
import {
  readSubActivity,
  readSubagentMetadata,
  readSubagentUsage,
  type SubagentMetadata,
  type SubToolActivity,
  type ToolActivityUsage,
} from "./subagent-metadata.ts";

const RendererPayloadSchema = Type.Object({
  content: Type.Optional(
    Type.Array(
      Type.Object({
        type: Type.String(),
        text: Type.Optional(Type.String()),
      }),
    ),
  ),
  details: Type.Optional(Type.Unknown()),
});

const ARTIFACT_PATTERNS = [/^\s*Full output:\s*(\S+)\s*$/m, /^\s*artifact:\s*(\S+)\s*$/m] as const;

export interface ToolResultFields extends SubagentMetadata {
  readonly details: ValueState<TaskProgress>;
  readonly sub: readonly SubToolActivity[];
  readonly usage: ToolActivityUsage;
}

interface RendererResult {
  readonly text: string;
  readonly fields: ToolResultFields;
  readonly taskFailed: boolean;
}

interface ToolResultStatusInput {
  readonly toolName: string;
  readonly text: string;
  readonly isError: boolean;
  readonly taskFailed: boolean;
}

export type ArtifactPathLookup = { readonly found: true; readonly path: string } | { readonly found: false };

export function readToolResultFields(details: unknown): ToolResultFields {
  const progressLookup = readTaskProgress(details);
  if (progressLookup.found) {
    const { progress } = progressLookup;
    return {
      details: { state: "present", value: progress },
      sub: progress.activity,
      usage: progress.usage,
      model: progress.model,
      thinkingLevel: progress.thinkingLevel,
    };
  }

  return {
    details: { state: "absent" },
    sub: readSubActivity(details),
    usage: readSubagentUsage(details),
    ...readSubagentMetadata(details),
  };
}

export function readRendererResult(value: unknown): RendererResult {
  if (!Value.Check(RendererPayloadSchema, value)) {
    return { text: "", fields: readToolResultFields(undefined), taskFailed: false };
  }
  return {
    text: extractText(value.content ?? []),
    fields: readToolResultFields(value.details),
    taskFailed: taskResultFailed(value.details),
  };
}

export function readToolResultStatus(input: ToolResultStatusInput): ActivityStatus {
  const isFailedTask = input.toolName === TASK_TOOL_NAME && input.taskFailed;
  const isFailedHarnessTool = isHarnessTool(input.toolName) && resultFailed(input.toolName, input.text);
  const isErrorResult = input.isError || isFailedTask || isFailedHarnessTool;
  return isErrorResult ? "error" : "success";
}

export function findArtifactPath(text: string): ArtifactPathLookup {
  for (const pattern of ARTIFACT_PATTERNS) {
    const match = pattern.exec(text);
    if (match === null) continue;
    const [, path] = match;
    if (path) return { found: true, path };
  }
  return { found: false };
}
