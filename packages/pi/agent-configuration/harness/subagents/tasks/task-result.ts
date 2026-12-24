import { Type } from "typebox";
import { Value } from "typebox/value";
import type { TaskProgress } from "./task-progress.ts";

const RESULT_SECTION_NAMES = [
  "status",
  "summary",
  "findings",
  "unresolved_questions",
  "checks",
  "files_changed",
  "risks",
  "errors",
] as const;

const SECTION_NAME_ALTERNATION = RESULT_SECTION_NAMES.join("|");

const FailedTaskDetailsSchema = Type.Object({
  status: Type.Union([Type.Literal("error"), Type.Literal("cancelled")]),
});

interface ParsedTaskOutput {
  readonly summary: string;
  readonly findings: readonly string[];
  readonly unresolvedQuestions: readonly string[];
  readonly checks: readonly string[];
  readonly filesChanged: readonly string[];
  readonly risks: readonly string[];
  readonly errors: readonly string[];
}

export interface TaskResult extends TaskProgress, ParsedTaskOutput {}

export function formatTaskErrorResult(id: string, title: string, message: string): string {
  const content = {
    id,
    title,
    status: "error",
    summary: "",
    findings: [],
    files_changed: [],
    errors: [message],
  };

  return JSON.stringify(content);
}

export function formatTaskResult(taskResult: TaskResult): string {
  const content = {
    id: taskResult.id,
    title: taskResult.title,
    role: taskResult.role,
    tools: taskResult.tools,
    verification_commands: taskResult.verificationCommands,
    status: taskResult.status,
    summary: taskResult.summary,
    findings: taskResult.findings,
    unresolved_questions: taskResult.unresolvedQuestions,
    checks: taskResult.checks,
    files_changed: taskResult.filesChanged,
    risks: taskResult.risks,
    errors: taskResult.errors,
  };

  return JSON.stringify(content);
}

function sectionItems(text: string, name: string): string[] {
  const pattern = new RegExp(
    `(?:^|\\r?\\n)${name}:[ \\t]*([\\s\\S]*?)(?=\\r?\\n(?:${SECTION_NAME_ALTERNATION}):|$)`,
    "i",
  );
  const match = pattern.exec(text);
  if (match === null) return [];

  const body = match[1];
  if (body === undefined) return [];

  return body
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*]\s*/, "").trim())
    .filter(Boolean);
}

export function parseTaskOutput(text: string): ParsedTaskOutput {
  const summary = sectionItems(text, "summary").join(" ") || text;

  return {
    summary,
    findings: sectionItems(text, "findings"),
    unresolvedQuestions: sectionItems(text, "unresolved_questions"),
    checks: sectionItems(text, "checks"),
    filesChanged: sectionItems(text, "files_changed"),
    risks: sectionItems(text, "risks"),
    errors: sectionItems(text, "errors"),
  };
}

export function taskResultFailed(details: unknown): boolean {
  return Value.Check(FailedTaskDetailsSchema, details);
}
