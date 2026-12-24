import { resolveTaskRole, TASK_TOOL_NAME } from "../../subagents/roles/task-roles.ts";
import { isUnknownArray, toValueState, type ValueState } from "../../values/value-state.ts";

export const EMPTY_VALUE_LABEL = "-";
export const NO_MODEL_LABEL = "model unknown";
const EMPTY_TEXT_LABEL = "(empty)";
export const NO_TEXT_LABEL = "(no text)";
const NONE_LABEL = "none";
const INVALID_LIST_LABEL = "invalid";
const TITLE_LINE_LABEL = "title: ";
export const LINE_BREAK_PATTERN = /\r?\n/g;
const TASK_DEFAULT_TOOLS = "search, read, run";

export function formatValue(value: unknown): string {
  if (typeof value === "string") return value.replace(LINE_BREAK_PATTERN, "\n    ");
  if (value === undefined) return "";

  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

function isString(element: unknown): element is string {
  return typeof element === "string";
}

function readStringList(value: unknown): ValueState<string[]> {
  if (!isUnknownArray(value)) return { state: "absent" };
  return { state: "present", value: value.filter(isString) };
}

export function readArgumentText(args: Record<string, unknown>, key: string): ValueState<string> {
  const argument = args[key];
  if (argument === undefined || argument === null) return { state: "absent" };
  return { state: "present", value: String(argument) };
}

function roleAndToolLines(
  args: Record<string, unknown>,
  selectedTools: ValueState<string[]>,
  verificationCommands: ValueState<string[]>,
): string[] {
  try {
    const resolved = resolveTaskRole({
      role: toValueState(args.role === undefined ? undefined : String(args.role)),
      tools: selectedTools,
      verificationCommands,
    });
    const effectiveTools = resolved.tools.join(", ") || NONE_LABEL;
    return [`role: ${resolved.role}`, `effective tools: ${effectiveTools}`];
  } catch {
    const role = typeof args.role === "string" ? args.role : TASK_TOOL_NAME;
    const tools = selectedTools.state === "present" ? selectedTools.value.join(", ") : INVALID_LIST_LABEL;
    return [`role: ${role}`, `tools: ${tools}`];
  }
}

function formatMissionInput(args: Record<string, unknown>): string {
  const selectedTools = readStringList(args.tools);
  const verificationCommands = readStringList(args.verificationCommands);
  const title = readArgumentText(args, "title");
  const lines = [
    title.state === "present" ? `${TITLE_LINE_LABEL}${title.value}` : TITLE_LINE_LABEL,
    ...roleAndToolLines(args, selectedTools, verificationCommands),
    `mission: ${args.mission}`,
  ];

  if (typeof args.context === "string") {
    lines.push(`context: ${args.context}`);
  }

  if (verificationCommands.state === "present" && verificationCommands.value.length > 0) {
    lines.push(`approved commands: ${verificationCommands.value.join("; ")}`);
  }

  const skills = isUnknownArray(args.skills) ? args.skills.join(", ") : NONE_LABEL;
  lines.push(`skills: ${skills}`);

  if (typeof args.model === "string") lines.push(`model: ${args.model}`);
  if (typeof args.reasoning === "string") lines.push(`reasoning: ${args.reasoning}`);
  if (typeof args.timeoutMs === "number") lines.push(`timeout: ${args.timeoutMs} ms`);

  return lines.join("\n");
}

function formatLegacyTaskInput(args: Record<string, unknown>): string {
  const prompt = typeof args.prompt === "string" ? args.prompt : EMPTY_TEXT_LABEL;
  const selectedTools = readStringList(args.tools);
  const toolList =
    selectedTools.state === "present" && selectedTools.value.length > 0
      ? selectedTools.value.join(", ")
      : TASK_DEFAULT_TOOLS;
  const cwd = typeof args.cwd === "string" ? args.cwd : "";
  const lines = ["instruction:", prompt, "", `tools: ${toolList}`];

  if (cwd) lines.push(`cwd: ${cwd}`);

  return lines.join("\n");
}

export function formatInput(tool: string, args: Record<string, unknown>): string {
  if (tool !== TASK_TOOL_NAME) return formatValue(args);
  if (typeof args.mission === "string") return formatMissionInput(args);

  return formatLegacyTaskInput(args);
}

export function formatOutput(text: string): string {
  if (!text) return EMPTY_TEXT_LABEL;

  try {
    const parsed: unknown = JSON.parse(text);
    return JSON.stringify(parsed, null, 2) ?? text;
  } catch {
    return text;
  }
}
