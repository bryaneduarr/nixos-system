import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type Static, Type } from "typebox";
import { Value } from "typebox/value";

const MESSAGE_ENTRY_TYPE = "message";
export const MODEL_CHANGE_ENTRY_TYPE = "model_change";
export const THINKING_LEVEL_CHANGE_ENTRY_TYPE = "thinking_level_change";

const SessionEntryTypeSchema = Type.Object({
  type: Type.String({ description: "Entry kind recorded in the session file." }),
});

const ModelChangeEntrySchema = Type.Object({
  provider: Type.String({ minLength: 1, description: "Provider identifier of the model selected." }),
  modelId: Type.String({ minLength: 1, description: "Model identifier selected in the session." }),
});

export const ThinkingLevelSchema = Type.Union([
  Type.Literal("off"),
  Type.Literal("minimal"),
  Type.Literal("low"),
  Type.Literal("medium"),
  Type.Literal("high"),
  Type.Literal("xhigh"),
  Type.Literal("max"),
]);

const ThinkingLevelChangeEntrySchema = Type.Object({
  thinkingLevel: ThinkingLevelSchema,
});

const SESSION_FILE_EXTENSION = ".jsonl";
const NOT_FOUND: ModelSelectionLookup = { found: false };
export const UNCHOSEN_THINKING: ThinkingChoice = { state: "unchosen" };

type ThinkingLevel = Static<typeof ThinkingLevelSchema>;

export type ThinkingChoice =
  | { readonly state: "chosen"; readonly level: ThinkingLevel }
  | { readonly state: "unchosen" };

export interface ModelSelection {
  readonly provider: string;
  readonly id: string;
  readonly thinking: ThinkingChoice;
}

export type ModelSelectionLookup =
  | { readonly found: true; readonly selection: ModelSelection }
  | { readonly found: false };

interface SessionFile {
  readonly path: string;
  readonly modified: number;
}

type SessionFileListing =
  | { readonly listed: true; readonly files: readonly SessionFile[] }
  | { readonly listed: false };

export type ExcludedSessionFile = { readonly state: "excluded"; readonly path: string } | { readonly state: "none" };

function isExcluded(path: string, excludedFile: ExcludedSessionFile): boolean {
  return excludedFile.state === "excluded" && excludedFile.path === path;
}

function collectSessionFilesIn(directory: string, excludedFile: ExcludedSessionFile): readonly SessionFile[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry): readonly SessionFile[] => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return collectSessionFilesIn(path, excludedFile);
    const isSessionFile = entry.isFile() && entry.name.endsWith(SESSION_FILE_EXTENSION);
    if (!isSessionFile || isExcluded(path, excludedFile)) return [];
    return [{ path, modified: statSync(path).mtimeMs }];
  });
}

function collectSessionFiles(directory: string, excludedFile: ExcludedSessionFile): SessionFileListing {
  try {
    return { listed: true, files: collectSessionFilesIn(directory, excludedFile) };
  } catch {
    return { listed: false };
  }
}

function hasEntryType(entry: unknown, type: string): boolean {
  return Value.Check(SessionEntryTypeSchema, entry) && entry.type === type;
}

function sessionModelFromEntry(entry: unknown): ModelSelectionLookup {
  if (!Value.Check(ModelChangeEntrySchema, entry)) return NOT_FOUND;
  return { found: true, selection: { provider: entry.provider, id: entry.modelId, thinking: UNCHOSEN_THINKING } };
}

function latestModelChange(entries: readonly unknown[]): ModelSelectionLookup {
  for (const entry of entries.toReversed()) {
    if (!hasEntryType(entry, MODEL_CHANGE_ENTRY_TYPE)) continue;
    const lookup = sessionModelFromEntry(entry);
    if (lookup.found) return lookup;
  }
  return NOT_FOUND;
}

function latestThinkingChoice(entries: readonly unknown[]): ThinkingChoice {
  for (const entry of entries.toReversed()) {
    if (!hasEntryType(entry, THINKING_LEVEL_CHANGE_ENTRY_TYPE)) continue;
    if (Value.Check(ThinkingLevelChangeEntrySchema, entry)) {
      return { state: "chosen", level: entry.thinkingLevel };
    }
  }
  return UNCHOSEN_THINKING;
}

function modelFromSessionEntries(entries: readonly unknown[]): ModelSelectionLookup {
  const modelChangeCount = entries.filter((entry) => hasEntryType(entry, MODEL_CHANGE_ENTRY_TYPE)).length;
  const hasMessage = entries.some((entry) => hasEntryType(entry, MESSAGE_ENTRY_TYPE));
  const model = latestModelChange(entries);
  const isUsableSession = hasMessage || modelChangeCount > 1;
  if (!model.found || !isUsableSession) return NOT_FOUND;
  return { found: true, selection: { ...model.selection, thinking: latestThinkingChoice(entries) } };
}

function readSessionFileModel(path: string): ModelSelectionLookup {
  try {
    const entries = readFileSync(path, "utf8")
      .trimEnd()
      .split("\n")
      .map((line): unknown => JSON.parse(line));
    return modelFromSessionEntries(entries);
  } catch {
    return NOT_FOUND;
  }
}

function newestFirst(a: SessionFile, b: SessionFile): number {
  return b.modified - a.modified;
}

export function recentSessionModel(excludedFile: ExcludedSessionFile): ModelSelectionLookup {
  const listing = collectSessionFiles(join(homedir(), ".pi", "agent", "sessions"), excludedFile);
  if (!listing.listed) return { found: false };
  for (const file of listing.files.toSorted(newestFirst)) {
    const lookup = readSessionFileModel(file.path);
    if (lookup.found) return lookup;
  }
  return { found: false };
}
