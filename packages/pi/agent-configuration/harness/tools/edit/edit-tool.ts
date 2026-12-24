import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createHarnessRenderers } from "../../tool-rendering/harness-renderers.ts";
import { type BackendToolExecutor, callBackendTool, LSP_DIAGNOSTICS_TOOL } from "../backend-tools.ts";
import { EDIT_TOOL_NAME } from "../harness-tools.ts";
import { resolveToolPath } from "../tool-paths.ts";
import { toTextToolResult } from "../tool-result.ts";
import { editFile } from "./apply-edit.ts";
import {
  type EditParameters,
  EditParamsSchema,
  type EditRequest,
  prepareEditArguments,
  toEditRequest,
} from "./edit-request.ts";

const DIAGNOSTIC_FILE_PATTERN = /\.[cm]?[jt]sx?$/;
const EDIT_TOOL_LABEL = "Edit";

const EDIT_TOOL_DESCRIPTION = [
  "Modify files with precise patches.",
  "Supports exact replacements, file creation, deletion, and moves.",
  "Returns a compact name and diff summary instead of the whole file.",
].join(" ");

const EDIT_TOOL_PROMPT_SNIPPET = "Apply precise file edits and report a compact diff";

const EDIT_TOOL_GUIDELINES = [
  "Use edit for code changes; prefer exact-text replacements over rewriting whole files.",
] as const;

async function readEditDiagnostics(executor: BackendToolExecutor, request: EditRequest): Promise<string> {
  const { change } = request;
  if (change.op === "delete") return "";

  const file = change.op === "move" ? change.destination : change.path;
  if (!DIAGNOSTIC_FILE_PATTERN.test(file)) return "";

  const diagnostics = await callBackendTool(executor, LSP_DIAGNOSTICS_TOOL, {
    filePath: resolveToolPath(request.cwd, file),
  });
  return diagnostics.found ? `\n\n${diagnostics.text}` : "";
}

async function executeEdit(backend: BackendToolExecutor, cwd: string, params: EditParameters): Promise<string> {
  const validation = toEditRequest(cwd, params);
  if (!validation.valid) return validation.summary;

  const result = await editFile(validation.request);
  const diagnostics = result.changed ? await readEditDiagnostics(backend, validation.request) : "";
  return `${result.summary}${diagnostics}`;
}

export function registerEditTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: EDIT_TOOL_NAME,
    label: EDIT_TOOL_LABEL,
    description: EDIT_TOOL_DESCRIPTION,
    promptSnippet: EDIT_TOOL_PROMPT_SNIPPET,
    promptGuidelines: [...EDIT_TOOL_GUIDELINES],
    parameters: EditParamsSchema,
    prepareArguments: prepareEditArguments,
    ...createHarnessRenderers(EDIT_TOOL_NAME),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      return toTextToolResult(await executeEdit(ctx, ctx.cwd, params));
    },
  });
}
