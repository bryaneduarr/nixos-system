import type { ExtensionToolContext, ToolLoadout, ToolLoadoutChanges } from "@earendil-works/pi-coding-agent";
import { extractText } from "./tool-result.ts";

export const LSP_DIAGNOSTICS_TOOL = "lsp_diagnostics";
export const LSP_WORKSPACE_SYMBOLS_TOOL = "lsp_workspace_symbols";
export const TREE_SITTER_DEFINITION_TOOL = "find_definition";
export const TREE_SITTER_CALLERS_TOOL = "find_callers";
export const FFF_FIND_TOOL = "find";

export const BACKEND_TOOLS = [
  LSP_DIAGNOSTICS_TOOL,
  LSP_WORKSPACE_SYMBOLS_TOOL,
  TREE_SITTER_DEFINITION_TOOL,
  TREE_SITTER_CALLERS_TOOL,
  FFF_FIND_TOOL,
] as const;

export const BACKEND_TOOL_NAMES: ReadonlySet<string> = new Set<string>(BACKEND_TOOLS);

const BACKEND_NO_ANSWER_PATTERNS = [
  /^No (matches|files|symbols|definition|callers|callees)\b/,
  /^No LSP (workspace symbols|\w+ locations)\b/,
  /^\w+ failed: /,
] as const;

const BACKEND_TIMEOUT_MS = 8000;

export type BackendToolExecutor = Pick<ExtensionToolContext, "executeTool">;

export type BackendToolResult =
  | {
      readonly found: true;
      readonly text: string;
    }
  | {
      readonly found: false;
    };

export async function callBackendTool(
  executor: BackendToolExecutor,
  toolName: string,
  toolArguments: Record<string, unknown>,
): Promise<BackendToolResult> {
  const timeout = AbortSignal.timeout(BACKEND_TIMEOUT_MS);
  try {
    const outcome = await executor.executeTool(toolName, toolArguments, { signal: timeout });
    if (outcome.isError || timeout.aborted) return { found: false };
    const text = extractText(outcome.result.content).trim();
    const isNoAnswer = BACKEND_NO_ANSWER_PATTERNS.some((pattern) => pattern.test(text));
    return text && !isNoAnswer ? { found: true, text } : { found: false };
  } catch {
    return { found: false };
  }
}

export function hideBackendDeclarations(loadout: Pick<ToolLoadout, "declared">): ToolLoadoutChanges {
  const hiddenDeclarations = loadout.declared.map((tool) => tool.name).filter((name) => BACKEND_TOOL_NAMES.has(name));
  return { hiddenDeclarations };
}
