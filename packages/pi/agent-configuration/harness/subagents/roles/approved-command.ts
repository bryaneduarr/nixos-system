import { defineTool } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runCommand, toToolCancellation } from "../../tools/tool-process.ts";
import { clampLines } from "../../values/text-lines.ts";
import { toValueState, type ValueState } from "../../values/value-state.ts";
import { APPROVED_COMMAND_TOOL } from "./task-roles.ts";

const APPROVED_COMMAND_TIMEOUT_MS = 120_000;
const APPROVED_COMMAND_MAX_OUTPUT_CHARS = 6000;
const APPROVED_COMMAND_MAX_OUTPUT_LINES = 160;
const APPROVED_COMMAND_REFUSED_EXIT_CODE = 126;

const ApprovedCommandParams = Type.Object({
  command: Type.String({
    minLength: 1,
    description: "An exact command from the parent-approved list.",
  }),
});

interface ApprovedCommandOutcome {
  readonly text: string;
  readonly exitCode: number;
  readonly isError: boolean;
}

interface RunApprovedCommandInput {
  readonly approvedCommands: readonly string[];
  readonly command: string;
  readonly cwd: string;
  readonly signal: ValueState<AbortSignal>;
}

export async function runApprovedCommand(input: RunApprovedCommandInput): Promise<ApprovedCommandOutcome> {
  if (!input.approvedCommands.includes(input.command)) {
    return {
      text: "Blocked: command is not on the approved list.",
      exitCode: APPROVED_COMMAND_REFUSED_EXIT_CODE,
      isError: true,
    };
  }

  const result = await runCommand({
    command: { form: "shell", shellLine: input.command },
    cwd: input.cwd,
    timeoutMs: APPROVED_COMMAND_TIMEOUT_MS,
    cancellation: toToolCancellation(input.signal.state === "present" ? input.signal.value : undefined),
  });
  const outputParts = [result.stdout, result.stderr].filter(Boolean);
  const separator = result.stdout && result.stderr ? "\n" : "";
  const rawOutput = outputParts.join(separator).trimEnd();
  const bounded = clampLines(rawOutput, APPROVED_COMMAND_MAX_OUTPUT_LINES, APPROVED_COMMAND_MAX_OUTPUT_CHARS);
  const outputLines = [`exit: ${result.code}`];

  const isKilledByOtherCause = result.killed && !result.timedOut;
  if (result.timedOut) outputLines.push("timed out");
  if (isKilledByOtherCause) outputLines.push("terminated");
  if (bounded.text) outputLines.push(`\n${bounded.text}`);
  if (bounded.truncated) outputLines.push("\n[output truncated]");

  return {
    text: outputLines.join("\n"),
    exitCode: result.code,
    isError: false,
  };
}

export function createApprovedCommandTool(approvedCommands: readonly string[]) {
  return defineTool({
    name: APPROVED_COMMAND_TOOL,
    label: "Approved command",
    description: "Run one exact command approved by the parent for this assignment.",
    promptSnippet: "Run only an exact parent-approved verification command",
    promptGuidelines: ["Pass an approved command exactly as listed. Do not add flags or shell operators."],
    parameters: ApprovedCommandParams,
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const outcome = await runApprovedCommand({
        approvedCommands,
        command: params.command,
        cwd: ctx.cwd,
        signal: toValueState(signal),
      });

      return {
        content: [{ type: "text", text: outcome.text }],
        details: { command: params.command, exitCode: outcome.exitCode },
        isError: outcome.isError,
      };
    },
  });
}
