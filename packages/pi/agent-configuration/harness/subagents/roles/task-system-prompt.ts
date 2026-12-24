import { APPROVED_COMMAND_TOOL, type ResolvedTaskRole, TASK_TOOL_NAME } from "./task-roles.ts";

const PARENT_PROMPT_PROVIDERS = ["claude-bridge"] as const;

const SUBAGENT_PROMPT_HEADING =
  "# Subagent instructions\n\nYou are now a subagent. The instructions below replace the parent's task, tools, and response style.";

const LEGACY_SYSTEM_PROMPT = [
  "You are an isolated subagent.",
  "Complete the assigned mission and report only verified results.",
  "Use only your available tools and skills.",
  "End with status, summary, findings, files_changed, and errors sections.",
].join(" ");

const RESULT_FORMAT_INSTRUCTION = [
  "End with status, summary, findings, unresolved_questions, checks, files_changed, risks, and errors sections.",
  "Use an empty value when a section has no items.",
].join(" ");

const NO_VERIFICATION_COMMANDS_INSTRUCTION = "No verification commands are approved. Do not run shell commands.";

const ROLE_TOOL_INSTRUCTION = "Use only your available tools and skills. Do not infer permission from the mission.";

const ROLE_SYSTEM_PROMPT_PREFIX = "You are an isolated subagent assigned the";

interface ComposeTaskSystemPromptInput {
  readonly provider: string;
  readonly parentPrompt: string;
  readonly rolePrompt: string;
}

function approvedCommandInstructions(commands: readonly string[]): string {
  const approvedCommandLines = commands.map((command) => `- ${command}`).join("\n");
  return [`You may run only these exact approved commands with ${APPROVED_COMMAND_TOOL}:`, approvedCommandLines].join(
    "\n",
  );
}

export function buildTaskSystemPrompt(resolved: ResolvedTaskRole): string {
  if (resolved.role === TASK_TOOL_NAME) return LEGACY_SYSTEM_PROMPT;

  const commandInstructions =
    resolved.verificationCommands.length > 0
      ? approvedCommandInstructions(resolved.verificationCommands)
      : NO_VERIFICATION_COMMANDS_INSTRUCTION;

  return [
    `${ROLE_SYSTEM_PROMPT_PREFIX} ${resolved.role} role.`,
    resolved.instruction,
    commandInstructions,
    ROLE_TOOL_INSTRUCTION,
    RESULT_FORMAT_INSTRUCTION,
  ].join("\n\n");
}

export function composeTaskSystemPrompt(input: ComposeTaskSystemPromptInput): string {
  const needsParentPrompt = PARENT_PROMPT_PROVIDERS.some((provider) => provider === input.provider);
  if (!needsParentPrompt) return input.rolePrompt;

  return `${input.parentPrompt}\n\n${SUBAGENT_PROMPT_HEADING}\n\n${input.rolePrompt}`;
}
