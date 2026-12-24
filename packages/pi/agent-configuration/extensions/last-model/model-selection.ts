import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext, SessionStartEvent } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { Value } from "typebox/value";
import {
  type ExcludedSessionFile,
  MODEL_CHANGE_ENTRY_TYPE,
  type ModelSelection,
  type ModelSelectionLookup,
  recentSessionModel,
  THINKING_LEVEL_CHANGE_ENTRY_TYPE,
  type ThinkingChoice,
  ThinkingLevelSchema,
  UNCHOSEN_THINKING,
} from "./session-models.ts";

const MODEL_STATE_FILE_NAME = "last-model.json";
const MODEL_STATE_FILE_MODE = 0o600;
export const TUI_RUNTIME_MODE = "tui";
const STARTUP_SESSION_REASON = "startup";
export const NEW_SESSION_REASON = "new";

const EXPLICIT_STARTUP_ARGUMENTS: readonly string[] = [
  "--model",
  "--provider",
  "--models",
  "--continue",
  "-c",
  "--resume",
  "-r",
  "--session",
  "--session-id",
  "--fork",
];

const EXPLICIT_STARTUP_ARGUMENT_PREFIXES: readonly string[] = [
  "--model=",
  "--provider=",
  "--models=",
  "--session=",
  "--session-id=",
];

const SavedModelFileSchema = Type.Object({
  provider: Type.String({ minLength: 1, description: "Provider identifier of the saved model." }),
  id: Type.String({ minLength: 1, description: "Model identifier within the provider." }),
});

function hasExplicitStartupSelection(): boolean {
  return process.argv.slice(2).some((argument) => {
    const isExplicitArgument = EXPLICIT_STARTUP_ARGUMENTS.includes(argument);
    const hasExplicitPrefix = EXPLICIT_STARTUP_ARGUMENT_PREFIXES.some((prefix) => argument.startsWith(prefix));
    return isExplicitArgument || hasExplicitPrefix;
  });
}

function thinkingChoiceFrom(value: unknown): ThinkingChoice {
  return Value.Check(ThinkingLevelSchema, value) ? { state: "chosen", level: value } : UNCHOSEN_THINKING;
}

function savedModelFromFile(value: unknown): ModelSelectionLookup {
  if (!Value.Check(SavedModelFileSchema, value)) return { found: false };
  const thinkingValue = "thinkingLevel" in value ? value.thinkingLevel : undefined;
  return {
    found: true,
    selection: { provider: value.provider, id: value.id, thinking: thinkingChoiceFrom(thinkingValue) },
  };
}

function resolveModelStateDirectory(): string {
  const stateHome = process.env.XDG_STATE_HOME || join(homedir(), ".local", "state");
  return join(stateHome, "pi");
}

function readSavedModel(): ModelSelectionLookup {
  try {
    const value: unknown = JSON.parse(readFileSync(join(resolveModelStateDirectory(), MODEL_STATE_FILE_NAME), "utf8"));
    return savedModelFromFile(value);
  } catch {
    return { found: false };
  }
}

function hasSessionContent(ctx: ExtensionContext): boolean {
  return ctx.sessionManager
    .getEntries()
    .some((entry) => entry.type !== MODEL_CHANGE_ENTRY_TYPE && entry.type !== THINKING_LEVEL_CHANGE_ENTRY_TYPE);
}

function isInScope(ctx: ExtensionContext, selection: ModelSelection): boolean {
  return (
    ctx.scopedModels.length === 0 ||
    ctx.scopedModels.some((scoped) => scoped.model.provider === selection.provider && scoped.model.id === selection.id)
  );
}

function excludedSessionFile(ctx: ExtensionContext): ExcludedSessionFile {
  const sessionFile = ctx.sessionManager.getSessionFile();
  return sessionFile === undefined ? { state: "none" } : { state: "excluded", path: sessionFile };
}

function isRestoreEligible(event: SessionStartEvent, ctx: ExtensionContext): boolean {
  const isTuiStartupOrNew =
    ctx.mode === TUI_RUNTIME_MODE && (event.reason === STARTUP_SESSION_REASON || event.reason === NEW_SESSION_REASON);
  const isExplicitStartup = event.reason === STARTUP_SESSION_REASON && hasExplicitStartupSelection();
  return isTuiStartupOrNew && !isExplicitStartup && !hasSessionContent(ctx);
}

function savedModelFileRecord(selection: ModelSelection) {
  const identity = { provider: selection.provider, id: selection.id };
  return selection.thinking.state === "chosen" ? { ...identity, thinkingLevel: selection.thinking.level } : identity;
}

export function saveModel(selection: ModelSelection): void {
  const stateDirectory = resolveModelStateDirectory();
  const stateFile = join(stateDirectory, MODEL_STATE_FILE_NAME);
  mkdirSync(stateDirectory, { recursive: true });
  const temporary = `${stateFile}.${process.pid}.${randomUUID()}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(savedModelFileRecord(selection))}\n`, { mode: MODEL_STATE_FILE_MODE });
  renameSync(temporary, stateFile);
}

export async function restoreSavedModel(
  pi: ExtensionAPI,
  event: SessionStartEvent,
  ctx: ExtensionContext,
): Promise<void> {
  if (!isRestoreEligible(event, ctx)) return;

  const saved = readSavedModel();
  const usesSavedModel = saved.found || event.reason !== STARTUP_SESSION_REASON;
  const lookup = usesSavedModel ? saved : recentSessionModel(excludedSessionFile(ctx));
  if (!lookup.found) return;
  const selection = lookup.selection;
  const model = ctx.modelRegistry.find(selection.provider, selection.id);
  if (!model || !isInScope(ctx, selection)) return;

  if (await pi.setModel(model)) {
    if (selection.thinking.state === "chosen") pi.setThinkingLevel(selection.thinking.level);
    if (!saved.found) saveModel(selection);
  }
}
