import { writeFile } from "node:fs/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { TASK_TOOL_NAME } from "../subagents/roles/task-roles.ts";
import { BACKEND_TOOLS } from "./backend-tools.ts";

export const CODEMODE_TOOL_NAME = "codemode";
export const CODEMODE_BOX_TITLE = "CODEMODE";
const HARNESS_STATUS_COMMAND_NAME = "harness-status";
const HARNESS_STATUS_DESCRIPTION = "Show the active harness tools";
export const SEARCH_TOOL_NAME = "search";
export const READ_TOOL_NAME = "read";
export const EDIT_TOOL_NAME = "edit";
export const RUN_TOOL_NAME = "run";
const HARNESS_TOOLS = [SEARCH_TOOL_NAME, READ_TOOL_NAME, EDIT_TOOL_NAME, RUN_TOOL_NAME] as const;
const WEB_TOOLS = ["web_search", "fetch_content", "get_search_content", "source_check"] as const;
const BUILTIN_MCP_TOOLS = [CODEMODE_TOOL_NAME, "tool_search"] as const;
const MCP_TOOL_PREFIX = "mcp__";
const HARNESS_TOOL_NAMES: ReadonlySet<string> = new Set<string>(HARNESS_TOOLS);
const BUILTIN_MCP_TOOL_NAMES: ReadonlySet<string> = new Set<string>(BUILTIN_MCP_TOOLS);
const ALLOWED_TOOL_SET = new Set<string>([...HARNESS_TOOLS, TASK_TOOL_NAME, ...WEB_TOOLS]);

export type HarnessTool = (typeof HARNESS_TOOLS)[number];

function isMcpTool(name: string): boolean {
  return name.startsWith(MCP_TOOL_PREFIX) || BUILTIN_MCP_TOOL_NAMES.has(name);
}

function enforceActiveTools(pi: ExtensionAPI): void {
  const registered = new Set(pi.getAllTools().map((tool) => tool.name));
  const registeredOptionalTools = [...WEB_TOOLS, ...BACKEND_TOOLS].filter((tool) => registered.has(tool));
  const activeMcpTools = pi.getActiveTools().filter(isMcpTool);
  pi.setActiveTools([...HARNESS_TOOLS, TASK_TOOL_NAME, ...registeredOptionalTools, ...activeMcpTools]);
}

function formatHarnessStatus(activeToolNames: readonly string[], registeredToolNames: readonly string[]): string {
  return [
    `active: ${activeToolNames.join(", ")}`,
    `registered: ${registeredToolNames.join(", ")}`,
    `harness: ${HARNESS_TOOLS.join(", ")}`,
  ].join("\n");
}

export function isHarnessTool(name: string): name is HarnessTool {
  return HARNESS_TOOL_NAMES.has(name);
}

async function writeStatusFile(pi: ExtensionAPI): Promise<void> {
  const target = process.env.PI_HARNESS_STATUS_FILE;
  if (!target) return;
  const statusPayload = {
    active: pi.getActiveTools(),
    all: pi.getAllTools().map((tool) => tool.name),
    harness: [...HARNESS_TOOLS],
  };
  try {
    await writeFile(target, JSON.stringify(statusPayload, null, 2), "utf8");
  } catch {
    return;
  }
}

export function registerHarnessStatusCommand(pi: ExtensionAPI): void {
  pi.registerCommand(HARNESS_STATUS_COMMAND_NAME, {
    description: HARNESS_STATUS_DESCRIPTION,
    handler: async (_args, ctx) => {
      enforceActiveTools(pi);
      await writeStatusFile(pi);
      const registeredToolNames = pi.getAllTools().map((tool) => tool.name);
      ctx.ui.notify(formatHarnessStatus(pi.getActiveTools(), registeredToolNames), "info");
    },
  });
}

export function installToolEvents(pi: ExtensionAPI): void {
  pi.on("session_start", async () => {
    enforceActiveTools(pi);
    await writeStatusFile(pi);
  });

  pi.on("resources_discover", async () => {
    enforceActiveTools(pi);
  });

  pi.on("before_agent_start", async () => {
    enforceActiveTools(pi);
  });

  pi.on("turn_start", async () => {
    enforceActiveTools(pi);
  });

  pi.on("tool_call", async (event) => {
    const isNestedCall = event.parentToolCallId !== undefined;
    const isAllowedTool = ALLOWED_TOOL_SET.has(event.toolName) || isMcpTool(event.toolName);
    if (!isNestedCall && !isAllowedTool) {
      const reason = [
        `Tool "${event.toolName}" is not enabled in this session.`,
        "Use the harness tools or the approved local web research tools.",
      ].join(" ");
      return {
        block: true,
        reason,
      };
    }
  });
}
