import { stripVTControlCharacters } from "node:util";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createHarnessRenderers } from "../../tool-rendering/harness-renderers.ts";
import { clampLines, headTail, MAX_TEXT_CHARS, MAX_TEXT_LINES, splitLines } from "../../values/text-lines.ts";
import { RUN_TOOL_NAME } from "../harness-tools.ts";
import { RUN_DIR, RUN_OUTPUT_EXTENSION, WORK_DIR, writeArtifact } from "../tool-paths.ts";
import { COMMAND_NOT_FOUND_EXIT_CODE, type ExecResult, runCommand, toToolCancellation } from "../tool-process.ts";
import { toTextToolResult } from "../tool-result.ts";
import {
  DEFAULT_RUN_DIRECTORY,
  DEFAULT_RUN_TIMEOUT_MS,
  describeBlockedRunDirectory,
  type ExecuteRunRequest,
  MISSING_COMMAND_HINT,
  type OutputSummary,
  prepareRunArguments,
  prepareRunDirectory,
  RUN_HEAD_LINES,
  RUN_TAIL_LINES,
  RunParamsSchema,
  type RunRequest,
} from "./run-request.ts";

const RUN_TOOL_LABEL = "Run";

const RUN_TOOL_DESCRIPTION = [
  "Run a shell command when no specialized tool covers the operation.",
  "Commands already start in the session directory; never prefix them with `cd`, and pass `cwd` to run elsewhere.",
  `Captures exit code, compresses large output, and stores the full output under ${WORK_DIR}/${RUN_DIR}.`,
  "The exit code is the last command's; use `set -o pipefail` or `&&` when earlier pipeline steps must succeed.",
  "The host is NixOS: run missing tools with `nix shell nixpkgs#<package> -c <command>`.",
].join(" ");

const RUN_TOOL_PROMPT_SNIPPET = "Run shell commands not covered by search, read, or edit";

const RUN_TOOL_GUIDELINES = [
  "Use run only when search, read, or edit does not cover the operation: read files with read, not cat, sed, head, or tail; find text and files with search, not grep, rg, find, or ls.",
  "Do not start run commands with `cd`; set `cwd` instead.",
  "In shell commands, use `fd` instead of `find` and `rg` instead of `grep`; both are faster and skip ignored files.",
  "Use `ast-grep` for code shapes, `jq` for JSON, and `yq` for YAML instead of Python or `sed` one-liners.",
  "Scope shell searches to the project or a known folder, never the whole home directory or `/`.",
  "Also installed: `xxd`, `dig`, `lsof`, `pstree`, and `brotli`; apt, dpkg, and pip installs are unavailable.",
] as const;

function combineCommandOutput(result: ExecResult): string {
  return stripVTControlCharacters(
    [result.stdout, result.stderr]
      .filter((part) => part.trim().length > 0)
      .join(result.stdout && result.stderr ? "\n" : ""),
  ).trimEnd();
}

function formatRunHeader(result: ExecResult): string {
  const isTerminated = result.killed && !result.timedOut;
  const isMissingCommand = result.code === COMMAND_NOT_FOUND_EXIT_CODE;
  return [
    `exit: ${result.code}`,
    result.timedOut ? "timed out" : "",
    isTerminated ? "terminated" : "",
    isMissingCommand ? MISSING_COMMAND_HINT : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function summarizeOutput(output: string): OutputSummary {
  const lines = splitLines(output);
  const tsErrors = lines.filter((line) => /error TS\d+/.test(line)).length;
  const genericErrors = lines.filter((line) => /(^|\s)(error|failed|exception):/i.test(line)).length;
  const parts: string[] = [];
  if (tsErrors > 0) parts.push(`TypeScript errors: ${tsErrors}`);
  if (genericErrors > 0) parts.push(`error lines: ${genericErrors}`);
  return parts.length > 0 ? { found: true, text: parts.join(", ") } : { found: false };
}

export async function runShell(request: RunRequest): Promise<string> {
  const command = request.command.trim();
  if (!command) return "exit: 2\n\nNo command provided.";

  const result = await runCommand({
    command: { form: "shell", shellLine: command },
    cwd: request.directory,
    timeoutMs: request.timeoutMs,
    cancellation: request.cancellation,
  });

  const combined = combineCommandOutput(result);
  const header = formatRunHeader(result);

  if (!combined) {
    return header;
  }

  const lines = splitLines(combined);
  const fitsInline = combined.length <= MAX_TEXT_CHARS && lines.length <= MAX_TEXT_LINES;
  if (fitsInline) {
    return `${header}\n\n${combined}`;
  }

  const artifact = await writeArtifact({
    cwd: request.cwd,
    kind: RUN_DIR,
    extension: RUN_OUTPUT_EXTENSION,
    content: combined,
  });
  const preview = headTail(combined, RUN_HEAD_LINES, RUN_TAIL_LINES).text;
  const clipped = clampLines(preview, MAX_TEXT_LINES, MAX_TEXT_CHARS).text;
  const summary = summarizeOutput(combined);
  const omitted = Math.max(0, lines.length - (RUN_HEAD_LINES + RUN_TAIL_LINES));

  return [
    header,
    summary.found ? `\n${summary.text}` : "",
    "",
    clipped,
    `\n... ${omitted} lines omitted ...`,
    `\nFull output:\n${artifact}`,
  ]
    .filter((part) => part !== "")
    .join("\n");
}

async function executeRun(request: ExecuteRunRequest) {
  const { cwd, parameters, cancellation } = request;
  const runDirectory = await prepareRunDirectory(cwd, parameters.cwd ?? DEFAULT_RUN_DIRECTORY);
  if (runDirectory.state === "blocked") {
    return { isError: true, ...toTextToolResult(describeBlockedRunDirectory(runDirectory)) };
  }
  const text = await runShell({
    cwd,
    directory: runDirectory.directory,
    command: parameters.command,
    timeoutMs: parameters.timeoutMs ?? DEFAULT_RUN_TIMEOUT_MS,
    cancellation,
  });
  return toTextToolResult(text);
}

export function registerRunTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: RUN_TOOL_NAME,
    label: RUN_TOOL_LABEL,
    description: RUN_TOOL_DESCRIPTION,
    promptSnippet: RUN_TOOL_PROMPT_SNIPPET,
    promptGuidelines: [...RUN_TOOL_GUIDELINES],
    parameters: RunParamsSchema,
    prepareArguments: prepareRunArguments,
    ...createHarnessRenderers(RUN_TOOL_NAME),
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      return executeRun({ cwd: ctx.cwd, parameters: params, cancellation: toToolCancellation(signal) });
    },
  });
}
