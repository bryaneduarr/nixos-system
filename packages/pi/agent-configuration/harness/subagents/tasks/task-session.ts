import {
  type AgentSession,
  type CreateAgentSessionOptions,
  createAgentSession,
  DefaultResourceLoader,
  getAgentDir,
  type ModelRuntime,
  SessionManager,
  SettingsManager,
  type ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import type { ValueState } from "../../values/value-state.ts";
import type { SubagentTool } from "../roles/task-roles.ts";
import type { TaskModel } from "./task-request.ts";

interface CreateTaskResourceLoaderInput {
  readonly cwd: string;
  readonly systemPrompt: string;
  readonly skillNames: readonly string[];
}

interface CreateTaskSessionInput {
  readonly cwd: string;
  readonly model: TaskModel;
  readonly runtime: ModelRuntime;
  readonly thinkingLevel: NonNullable<CreateAgentSessionOptions["thinkingLevel"]>;
  readonly tools: readonly SubagentTool[];
  readonly customTools: readonly ToolDefinition[];
  readonly resourceLoader: DefaultResourceLoader;
}

export interface PromptTaskOutcome {
  readonly timedOut: boolean;
  readonly promptError: ValueState<string>;
}

interface PromptTaskSessionInput {
  readonly session: AgentSession;
  readonly prompt: string;
  readonly signal: AbortSignal;
  readonly timeoutMs: ValueState<number>;
}

export async function createTaskResourceLoader(input: CreateTaskResourceLoaderInput): Promise<DefaultResourceLoader> {
  const selectedSkills = new Set(input.skillNames);
  const loader = new DefaultResourceLoader({
    cwd: input.cwd,
    agentDir: getAgentDir(),
    noExtensions: true,
    noPromptTemplates: true,
    noThemes: true,
    noContextFiles: true,
    systemPrompt: input.systemPrompt,
    skillsOverride: (base) => ({
      skills: base.skills.filter((skill) => selectedSkills.has(skill.name)),
      diagnostics: base.diagnostics,
    }),
  });
  await loader.reload();

  const foundSkillNames = new Set(loader.getSkills().skills.map((skill) => skill.name));
  const missingSkills = [...selectedSkills].filter((name) => !foundSkillNames.has(name));
  if (missingSkills.length > 0) {
    throw new Error(`Unknown skills: ${missingSkills.join(", ")}`);
  }

  return loader;
}

export async function createTaskSession(input: CreateTaskSessionInput): Promise<AgentSession> {
  const { session } = await createAgentSession({
    cwd: input.cwd,
    model: input.model,
    modelRuntime: input.runtime,
    thinkingLevel: input.thinkingLevel,
    tools: [...input.tools],
    customTools: [...input.customTools],
    resourceLoader: input.resourceLoader,
    settingsManager: SettingsManager.inMemory(),
    sessionManager: SessionManager.inMemory(input.cwd),
  });

  return session;
}

export async function promptTaskSession(input: PromptTaskSessionInput): Promise<PromptTaskOutcome> {
  const { session, signal } = input;
  let timedOut = false;
  let promptError: ValueState<string> = { state: "absent" };

  const abort = () => {
    void session.abort();
  };
  signal.addEventListener("abort", abort, { once: true });

  const timer =
    input.timeoutMs.state === "present" && input.timeoutMs.value
      ? setTimeout(() => {
          timedOut = true;
          abort();
        }, input.timeoutMs.value)
      : undefined;

  try {
    if (signal.aborted) {
      abort();
    } else {
      try {
        await session.prompt(input.prompt);
      } catch (error) {
        promptError = { state: "present", value: error instanceof Error ? error.message : String(error) };
      }
    }

    return { timedOut, promptError };
  } finally {
    if (timer) clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}
