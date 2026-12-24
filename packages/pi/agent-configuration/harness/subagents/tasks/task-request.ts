import { type ExtensionContext, ModelRuntime } from "@earendil-works/pi-coding-agent";
import { type Static, Type } from "typebox";
import type { SubagentModel } from "../../activity/parsing/subagent-metadata.ts";
import { toValueState, type ValueState } from "../../values/value-state.ts";
import { SUBAGENT_TOOLS, TASK_ROLES, type TaskRole, type TaskRoleInput } from "../roles/task-roles.ts";

const TASK_TITLE_MAX_LENGTH = 100;
const REASONING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh"] as const;
const TASK_TIMEOUT_MIN_MS = 1000;
const TASK_TIMEOUT_MAX_MS = 3_600_000;

export const TaskParams = Type.Object({
  title: Type.String({
    minLength: 1,
    maxLength: TASK_TITLE_MAX_LENGTH,
    description: "Short title shown in the conversation.",
  }),
  mission: Type.String({
    minLength: 1,
    description: "One concrete mission for this isolated worker.",
  }),
  role: Type.Optional(
    Type.Enum(TASK_ROLES, {
      type: "string",
      description: "Worker role. Defaults to the legacy generic task behavior when omitted.",
    }),
  ),
  context: Type.Optional(
    Type.String({
      description: "Only the background needed for this mission. No parent transcript is inherited.",
    }),
  ),
  model: Type.Optional(
    Type.String({
      description: "Optional provider/model ID. Defaults to the current model.",
    }),
  ),
  reasoning: Type.Optional(
    Type.Enum(REASONING_LEVELS, {
      type: "string",
      description: "Optional reasoning level. Defaults to the current level.",
    }),
  ),
  tools: Type.Optional(
    Type.Array(
      Type.Enum(SUBAGENT_TOOLS, {
        type: "string",
        description: "Exact tools this worker may call. The selected role can reject incompatible tools.",
      }),
      {
        uniqueItems: true,
        description: "Defaults to the selected role's tool set.",
      },
    ),
  ),
  verificationCommands: Type.Optional(
    Type.Array(Type.String({ minLength: 1 }), {
      uniqueItems: true,
      description: "Exact shell commands approved for implement or verify workers.",
    }),
  ),
  skills: Type.Optional(
    Type.Array(Type.String(), {
      uniqueItems: true,
      description: "Names of discoverable skills this worker may read. Defaults to none.",
    }),
  ),
  timeoutMs: Type.Optional(
    Type.Integer({
      minimum: TASK_TIMEOUT_MIN_MS,
      maximum: TASK_TIMEOUT_MAX_MS,
      description: "Maximum runtime in milliseconds.",
    }),
  ),
});

export const DEFAULT_TASK_REASONING_LEVEL = "medium";

type TaskInput = Static<typeof TaskParams>;

type ReasoningLevel = (typeof REASONING_LEVELS)[number];

export interface TaskRequest extends TaskRoleInput {
  readonly role: ValueState<TaskRole>;
  readonly title: string;
  readonly mission: string;
  readonly context: ValueState<string>;
  readonly model: ValueState<string>;
  readonly reasoning: ValueState<ReasoningLevel>;
  readonly skills: ValueState<readonly string[]>;
  readonly timeoutMs: ValueState<number>;
}

export type TaskModel = NonNullable<ExtensionContext["model"]>;

interface ResolveTaskModelInput {
  readonly runtime: ModelRuntime;
  readonly requestedModel: ValueState<string>;
  readonly currentModel: ValueState<TaskModel>;
}

export function toTaskRequest(input: TaskInput): TaskRequest {
  return {
    title: input.title,
    mission: input.mission,
    role: toValueState(input.role),
    tools: toValueState(input.tools),
    verificationCommands: toValueState(input.verificationCommands),
    context: toValueState(input.context),
    model: toValueState(input.model),
    reasoning: toValueState(input.reasoning),
    skills: toValueState(input.skills),
    timeoutMs: toValueState(input.timeoutMs),
  };
}

export async function createTaskModelRuntime(ctx: Pick<ExtensionContext, "modelRegistry">): Promise<ModelRuntime> {
  const runtime = await ModelRuntime.create();
  const registry = ctx.modelRegistry;
  for (const providerId of registry.getRegisteredProviderIds()) {
    const nativeProvider = registry.getRegisteredNativeProvider(providerId);
    if (nativeProvider) {
      runtime.registerNativeProvider(nativeProvider);
      continue;
    }
    const providerConfig = registry.getRegisteredProviderConfig(providerId);
    if (providerConfig) runtime.registerProvider(providerId, providerConfig);
  }

  return runtime;
}

export function describeTaskModel(model: TaskModel): SubagentModel {
  return {
    provider: model.provider,
    id: model.id,
    name: toValueState(model.name),
    reasoning: toValueState(model.reasoning),
    contextWindow: toValueState(model.contextWindow),
  };
}

function unknownModelHint(runtime: ModelRuntime, provider: string): string {
  const providerModels = runtime.getModels(provider).map((knownModel) => `${provider}/${knownModel.id}`);
  if (providerModels.length > 0) return `Models for ${provider}: ${providerModels.join(", ")}`;

  const availableProviders = new Set(runtime.getAvailableSnapshot().map((knownModel) => knownModel.provider));
  return `Use provider/model with one of these providers: ${[...availableProviders].join(", ")}`;
}

function requestedModelOrThrow(runtime: ModelRuntime, requestedModel: string): TaskModel {
  const [provider = "", ...modelParts] = requestedModel.split("/");
  const model = runtime.getModel(provider, modelParts.join("/"));
  if (!model) throw new Error(`Unknown model: ${requestedModel}. ${unknownModelHint(runtime, provider)}`);

  return model;
}

function currentModelOrThrow(currentModel: ValueState<TaskModel>): TaskModel {
  if (currentModel.state === "absent") throw new Error("Unknown model: current model");

  return currentModel.value;
}

export function resolveTaskModel(input: ResolveTaskModelInput): TaskModel {
  const { requestedModel } = input;
  if (requestedModel.state === "absent" || requestedModel.value === "") {
    return currentModelOrThrow(input.currentModel);
  }

  return requestedModelOrThrow(input.runtime, requestedModel.value);
}
