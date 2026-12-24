import type { ValueState } from "../../values/value-state.ts";

const READ_ONLY_SUBAGENT_TOOLS = ["read", "grep", "find", "ls"] as const;
const EDITING_SUBAGENT_TOOLS = ["edit", "write"] as const;
const LEGACY_SUBAGENT_TOOLS = [...READ_ONLY_SUBAGENT_TOOLS, "bash", ...EDITING_SUBAGENT_TOOLS] as const;
export const APPROVED_COMMAND_TOOL = "approved_command" as const;

const ROLE_DEFINITIONS: Record<TaskRole, TaskRoleDefinition> = {
  task: {
    defaultTools: READ_ONLY_SUBAGENT_TOOLS,
    allowedTools: LEGACY_SUBAGENT_TOOLS,
    instruction: "Complete the assigned mission and report only verified results.",
    acceptsVerificationCommands: false,
  },
  explore: {
    defaultTools: READ_ONLY_SUBAGENT_TOOLS,
    allowedTools: READ_ONLY_SUBAGENT_TOOLS,
    instruction: [
      "Map the bounded repository question.",
      "Cite repository paths in findings and list unresolved questions separately.",
      "Do not edit files or run commands.",
    ].join(" "),
    acceptsVerificationCommands: false,
  },
  implement: {
    defaultTools: [...READ_ONLY_SUBAGENT_TOOLS, ...EDITING_SUBAGENT_TOOLS],
    allowedTools: [...READ_ONLY_SUBAGENT_TOOLS, ...EDITING_SUBAGENT_TOOLS, APPROVED_COMMAND_TOOL],
    instruction: [
      "Make only the change authorized by the mission.",
      "Report changed paths, checks you ran and their results, and remaining risks.",
      "Do not claim checks you did not run.",
    ].join(" "),
    acceptsVerificationCommands: true,
  },
  verify: {
    defaultTools: READ_ONLY_SUBAGENT_TOOLS,
    allowedTools: [...READ_ONLY_SUBAGENT_TOOLS, APPROVED_COMMAND_TOOL],
    instruction: [
      "Check the requested change with fresh context.",
      "Do not modify files.",
      "If a check fails, stop and report the failure without repairing it.",
      "List passes, failures, and unverified requirements.",
    ].join(" "),
    acceptsVerificationCommands: true,
  },
};

export const TASK_TOOL_NAME = "task" as const;

export const SUBAGENT_TOOLS = [
  ...READ_ONLY_SUBAGENT_TOOLS,
  "bash",
  ...EDITING_SUBAGENT_TOOLS,
  APPROVED_COMMAND_TOOL,
] as const;

export const IMPLEMENT_TASK_ROLE = "implement" as const;
export const TASK_ROLES = [TASK_TOOL_NAME, "explore", IMPLEMENT_TASK_ROLE, "verify"] as const;

export type TaskRole = (typeof TASK_ROLES)[number];

export type SubagentTool = (typeof SUBAGENT_TOOLS)[number];

export interface ResolvedTaskRole {
  readonly role: TaskRole;
  readonly tools: readonly SubagentTool[];
  readonly verificationCommands: readonly string[];
  readonly instruction: string;
}

interface TaskRoleDefinition {
  readonly defaultTools: readonly SubagentTool[];
  readonly allowedTools: readonly SubagentTool[];
  readonly instruction: string;
  readonly acceptsVerificationCommands: boolean;
}

export interface TaskRoleInput {
  readonly role: ValueState<string>;
  readonly tools: ValueState<readonly string[]>;
  readonly verificationCommands: ValueState<readonly string[]>;
}

function isTaskRole(role: string): role is TaskRole {
  return TASK_ROLES.some((taskRole) => taskRole === role);
}

function isSubagentTool(tool: string): tool is SubagentTool {
  return SUBAGENT_TOOLS.some((subagentTool) => subagentTool === tool);
}

function hasBlankCommand(commands: readonly string[]): boolean {
  return commands.some((command) => command.trim() === "");
}

function hasDuplicateCommand(commands: readonly string[]): boolean {
  return new Set(commands).size !== commands.length;
}

export function resolveTaskRole(input: TaskRoleInput): ResolvedTaskRole {
  const requestedRole = input.role.state === "present" ? input.role.value : TASK_TOOL_NAME;
  if (!isTaskRole(requestedRole)) {
    throw new Error(`Unknown task role: ${requestedRole}. Allowed roles: ${TASK_ROLES.join(", ")}.`);
  }

  const definition = ROLE_DEFINITIONS[requestedRole];
  const verificationCommands = [
    ...(input.verificationCommands.state === "present" ? input.verificationCommands.value : []),
  ];
  if (hasBlankCommand(verificationCommands)) {
    throw new Error("Approved verification commands must not be empty.");
  }
  if (hasDuplicateCommand(verificationCommands)) {
    throw new Error("Approved verification commands must be unique.");
  }

  const hasVerificationCommands = verificationCommands.length > 0;
  if (hasVerificationCommands && !definition.acceptsVerificationCommands) {
    throw new Error(`Role "${requestedRole}" cannot receive approved verification commands.`);
  }

  const isToolListOmitted = input.tools.state === "absent";
  const requestedTools: string[] =
    input.tools.state === "present" ? [...input.tools.value] : [...definition.defaultTools];
  if (isToolListOmitted && hasVerificationCommands) {
    requestedTools.push(APPROVED_COMMAND_TOOL);
  }

  const disallowedTools = requestedTools.filter(
    (tool) => !definition.allowedTools.some((allowedTool) => allowedTool === tool),
  );
  if (disallowedTools.length > 0) {
    throw new Error(`Role "${requestedRole}" cannot use tool(s): ${disallowedTools.join(", ")}.`);
  }

  const requestsApprovedCommandTool = requestedTools.includes(APPROVED_COMMAND_TOOL);
  if (requestsApprovedCommandTool && !hasVerificationCommands) {
    throw new Error(
      [
        `Role "${requestedRole}" can use ${APPROVED_COMMAND_TOOL}`,
        "only when approved verification commands are provided.",
      ].join(" "),
    );
  }

  return {
    role: requestedRole,
    tools: requestedTools.filter(isSubagentTool),
    verificationCommands,
    instruction: definition.instruction,
  };
}
