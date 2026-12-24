import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createHarnessRenderers } from "../../tool-rendering/harness-renderers.ts";
import { hideBackendDeclarations } from "../backend-tools.ts";
import { SEARCH_TOOL_NAME } from "../harness-tools.ts";
import { toToolCancellation } from "../tool-process.ts";
import { toTextToolResult } from "../tool-result.ts";
import { searchRepo } from "./search-repo.ts";
import { SearchParamsSchema, toSearchRequest } from "./search-request.ts";

const SEARCH_TOOL_LABEL = "Search";

const SEARCH_TOOL_DESCRIPTION = [
  "Find filenames, text, symbols, definitions, references, tests, structural matches, or git history.",
  "Returns a small, classified result with omitted counts.",
  "Text queries are regular expressions; invalid patterns fall back to literal matching.",
].join(" ");

const SEARCH_TOOL_PROMPT_SNIPPET = "Locate files, symbols, references, and tests with bounded output";

const SEARCH_TOOL_GUIDELINES = [
  "Use search to locate relevant files, symbols, references, and tests before reading or editing.",
] as const;

export function registerSearchTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: SEARCH_TOOL_NAME,
    label: SEARCH_TOOL_LABEL,
    description: SEARCH_TOOL_DESCRIPTION,
    promptSnippet: SEARCH_TOOL_PROMPT_SNIPPET,
    promptGuidelines: [...SEARCH_TOOL_GUIDELINES],
    parameters: SearchParamsSchema,
    prepareLoadout: hideBackendDeclarations,
    ...createHarnessRenderers(SEARCH_TOOL_NAME),
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const request = toSearchRequest(params, {
        cwd: ctx.cwd,
        backend: ctx,
        cancellation: toToolCancellation(signal),
      });
      return toTextToolResult(await searchRepo(request));
    },
  });
}
