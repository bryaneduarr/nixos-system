import { Type } from "typebox";
import { Value } from "typebox/value";
import { CODEMODE_BOX_TITLE } from "../tools/harness-tools.ts";
import { plural } from "../values/format-measures.ts";
import { oneLine } from "../values/text-lines.ts";
import type { ValueState } from "../values/value-state.ts";
import { ERROR_DETAIL_FALLBACK } from "./result-details.ts";
import type { HarnessPresentation, HarnessVisualState } from "./result-presentation.ts";

const CodemodeArgumentsSchema = Type.Object({
  code: Type.String(),
});

const CodemodeDetailsSchema = Type.Object({
  calls: Type.Array(
    Type.Object({
      name: Type.String(),
      args: Type.String(),
      status: Type.Union([
        Type.Literal("running"),
        Type.Literal("ok"),
        Type.Literal("error"),
        Type.Literal("cancelled"),
      ]),
      durationMs: Type.Optional(Type.Number()),
      error: Type.Optional(Type.String()),
    }),
  ),
});

const CODEMODE_TARGET_FALLBACK = "Script";
const CODEMODE_DEFAULT_VERB = "Running";
const MAX_CODEMODE_TARGET_NAMES = 3;
const MAX_CODEMODE_CALL_ROWS = 6;

const CODEMODE_VERBS: readonly { readonly pattern: RegExp; readonly verb: string }[] = [
  { pattern: /search|find|query|list|grep/i, verb: "Searching" },
  { pattern: /fetch|get|read|view|open|load/i, verb: "Reading" },
  { pattern: /create|add|insert|write|update|edit|move|delete|append|send|set|post/i, verb: "Updating" },
];

const CODEMODE_CALL_ICONS: Readonly<Record<CodemodeCallStatus, string>> = {
  running: "\u2026",
  ok: "\u2713",
  error: "\u2717",
  cancelled: "\u2298",
};

const MCP_TOOL_PREFIX_PATTERN = /^mcp__.+?__/;
const SCRIPT_TOOL_CALL_PATTERN = /\btools\.([A-Za-z_$][\w$]*)/g;
const SCRIPT_HEADER_PATTERN = /^Script (completed|failed)\nWall time [\d.]+ seconds\nOutput:\n?/;
const SCRIPT_FAILED_PATTERN = /^Script failed/;
const SCRIPT_ERROR_LABEL = "Script error:";

type CodemodeCallStatus = "running" | "ok" | "error" | "cancelled";

export interface CodemodeCall {
  readonly name: string;
  readonly status: CodemodeCallStatus;
  readonly durationMs: ValueState<number>;
}

interface CodemodePresentationInput {
  readonly code: string;
  readonly calls: readonly CodemodeCall[];
  readonly text: string;
  readonly state: HarnessVisualState;
}

export function readCodemodeCalls(details: unknown): readonly CodemodeCall[] {
  if (!Value.Check(CodemodeDetailsSchema, details)) return [];
  return details.calls.map((call) => ({
    name: call.name,
    status: call.status,
    durationMs: call.durationMs === undefined ? { state: "absent" } : { state: "present", value: call.durationMs },
  }));
}

export function readScriptCode(args: unknown): string {
  return Value.Check(CodemodeArgumentsSchema, args) ? args.code : "";
}

function readScriptToolNames(code: string): readonly string[] {
  return [...code.matchAll(SCRIPT_TOOL_CALL_PATTERN)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));
}

function stripScriptHeader(text: string): string {
  return text.replace(SCRIPT_HEADER_PATTERN, "").trim();
}

function durationLabel(call: CodemodeCall): string {
  if (call.durationMs.state === "absent") return "";
  return ` ${(call.durationMs.value / 1000).toFixed(1)} s`;
}

function displayToolName(toolName: string): string {
  return toolName.replace(MCP_TOOL_PREFIX_PATTERN, "");
}

function codemodeCallRows(calls: readonly CodemodeCall[]): string[] {
  const rows = calls
    .slice(0, MAX_CODEMODE_CALL_ROWS)
    .map((call) => `${CODEMODE_CALL_ICONS[call.status]} ${displayToolName(call.name)}${durationLabel(call)}`);
  const hidden = calls.length - MAX_CODEMODE_CALL_ROWS;
  return hidden > 0 ? [...rows, `+${hidden} more calls`] : rows;
}

function codemodeErrorSummary(text: string): string {
  const reason = stripScriptHeader(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== "" && line !== SCRIPT_ERROR_LABEL);
  return reason === undefined ? ERROR_DETAIL_FALLBACK : oneLine(reason);
}

function codemodeOutputRows(text: string): string[] {
  const output = stripScriptHeader(text);
  if (output === "") return [];
  return [`Output: ${plural(output.split(/\r?\n/).length, "line")}, ${plural(output.length, "char")}`];
}

function verbFor(toolName: string): string {
  const match = CODEMODE_VERBS.find(({ pattern }) => pattern.test(toolName));
  return match === undefined ? CODEMODE_DEFAULT_VERB : match.verb;
}

function codemodeTarget(input: Pick<CodemodePresentationInput, "code" | "calls">): string {
  const rawNames = input.calls.length > 0 ? input.calls.map((call) => call.name) : readScriptToolNames(input.code);
  const [firstName] = rawNames;
  if (firstName === undefined) return CODEMODE_TARGET_FALLBACK;

  const names = [...new Set(rawNames.map(displayToolName))];
  const shown = names.slice(0, MAX_CODEMODE_TARGET_NAMES).join(", ");
  const hidden = names.length - MAX_CODEMODE_TARGET_NAMES;
  return `${verbFor(firstName)} ${shown}${hidden > 0 ? ` +${hidden}` : ""}`;
}

function codemodeSuccessSummary(calls: readonly CodemodeCall[]): string {
  return calls.length === 0 ? "no tool calls" : plural(calls.length, "tool call");
}

export function codemodePresentation(input: CodemodePresentationInput): HarnessPresentation {
  const base = { title: CODEMODE_BOX_TITLE, target: codemodeTarget(input) };
  const callRows = codemodeCallRows(input.calls);
  switch (input.state) {
    case "running":
      return { ...base, state: "running", details: callRows };
    case "error":
      return { ...base, state: "error", details: [codemodeErrorSummary(input.text), ...callRows] };
    case "success":
      return {
        ...base,
        state: "success",
        details: [codemodeSuccessSummary(input.calls), ...callRows, ...codemodeOutputRows(input.text)],
      };
    default:
      return input.state satisfies never;
  }
}

export function codemodeVisualState(text: string, isPartial: boolean, isError: boolean): HarnessVisualState {
  if (isPartial) return "running";
  return isError || SCRIPT_FAILED_PATTERN.test(text) ? "error" : "success";
}
