import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { type Static, Type } from "typebox";
import { Value } from "typebox/value";
import { RUN_TOOL_NAME } from "../../tools/harness-tools.ts";
import { splitLeadingCd } from "../../tools/run/run-request.ts";
import { MILLISECONDS_PER_DAY } from "../../values/format-measures.ts";

const SESSION_FILE_EXTENSION = ".jsonl";
export const SESSION_STATS_COMMAND_NAME = "session-stats";

export const SESSION_STATS_DESCRIPTION =
  "Show token, tool, and cost statistics for recent sessions: /session-stats [days]";

export const DEFAULT_STATS_DAYS = 7;
const SESSIONS_DIRECTORY_NAME = "sessions";

const ToolCallBlockSchema = Type.Object({
  type: Type.Literal("toolCall"),
  name: Type.String(),
  arguments: Type.Record(Type.String(), Type.Unknown()),
});

const AssistantEntrySchema = Type.Object({
  type: Type.Literal("message"),
  message: Type.Object({
    role: Type.Literal("assistant"),
    provider: Type.String(),
    model: Type.String(),
    usage: Type.Object({
      input: Type.Number(),
      cacheRead: Type.Number(),
      cacheWrite: Type.Number(),
      cost: Type.Object({
        total: Type.Number(),
      }),
    }),
    content: Type.Array(Type.Unknown()),
  }),
});

const ToolResultEntrySchema = Type.Object({
  type: Type.Literal("message"),
  message: Type.Object({
    role: Type.Literal("toolResult"),
    isError: Type.Boolean(),
  }),
});

const CompactionEntrySchema = Type.Object({
  type: Type.Literal("compaction"),
});

export interface ModelStats {
  turns: number;
  toolCalls: number;
  promptTokens: number;
  cacheReadTokens: number;
  largestPromptTokens: number;
  cost: number;
  toolErrors: number;
  cdPrefixedRuns: number;
}

interface StatsAccumulator {
  sessions: number;
  compactions: number;
  readonly models: Map<string, ModelStats>;
  readonly tools: Map<string, number>;
}

export interface SessionStats {
  readonly sessions: number;
  readonly compactions: number;
  readonly models: ReadonlyMap<string, ModelStats>;
  readonly tools: ReadonlyMap<string, number>;
}

async function sessionFilesSince(sessionsDirectory: string, sinceMs: number): Promise<string[]> {
  const projectDirectories = await readdir(sessionsDirectory, { withFileTypes: true });
  const files: string[] = [];
  for (const projectDirectory of projectDirectories.filter((entry) => entry.isDirectory())) {
    const projectPath = join(sessionsDirectory, projectDirectory.name);
    for (const name of await readdir(projectPath)) {
      const file = join(projectPath, name);
      if (name.endsWith(SESSION_FILE_EXTENSION) && (await stat(file)).mtimeMs >= sinceMs) files.push(file);
    }
  }
  return files;
}

function emptyModelStats(): ModelStats {
  return {
    turns: 0,
    toolCalls: 0,
    promptTokens: 0,
    cacheReadTokens: 0,
    largestPromptTokens: 0,
    cost: 0,
    toolErrors: 0,
    cdPrefixedRuns: 0,
  };
}

function parseLine(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function isCdPrefixedRun(block: unknown): boolean {
  if (!Value.Check(ToolCallBlockSchema, block) || block.name !== RUN_TOOL_NAME) return false;
  const command = block.arguments.command;
  return typeof command === "string" && splitLeadingCd(command).kind === "split";
}

function addAssistantTurn(entry: Static<typeof AssistantEntrySchema>, stats: StatsAccumulator): ModelStats {
  const { message } = entry;
  const key = `${message.provider}/${message.model}`;
  const currentModel = stats.models.get(key) ?? emptyModelStats();
  stats.models.set(key, currentModel);
  const prompt = message.usage.input + message.usage.cacheRead + message.usage.cacheWrite;
  currentModel.turns += 1;
  currentModel.promptTokens += prompt;
  currentModel.cacheReadTokens += message.usage.cacheRead;
  currentModel.largestPromptTokens = Math.max(currentModel.largestPromptTokens, prompt);
  currentModel.cost += message.usage.cost.total;
  for (const block of message.content) {
    if (!Value.Check(ToolCallBlockSchema, block)) continue;
    currentModel.toolCalls += 1;
    if (isCdPrefixedRun(block)) currentModel.cdPrefixedRuns += 1;
    const toolCount = stats.tools.get(block.name);
    stats.tools.set(block.name, toolCount === undefined ? 1 : toolCount + 1);
  }
  return currentModel;
}

function addSessionFile(content: string, stats: StatsAccumulator): void {
  let currentModel = emptyModelStats();
  for (const line of content.split("\n")) {
    const entry = parseLine(line);
    if (Value.Check(CompactionEntrySchema, entry)) stats.compactions += 1;
    if (Value.Check(ToolResultEntrySchema, entry) && entry.message.isError) currentModel.toolErrors += 1;
    if (Value.Check(AssistantEntrySchema, entry)) currentModel = addAssistantTurn(entry, stats);
  }
}

export async function collectSessionStats(sessionsDirectory: string, sinceMs: number): Promise<SessionStats> {
  const stats: StatsAccumulator = { sessions: 0, compactions: 0, models: new Map(), tools: new Map() };
  for (const file of await sessionFilesSince(sessionsDirectory, sinceMs)) {
    stats.sessions += 1;
    addSessionFile(await readFile(file, "utf8"), stats);
  }
  return stats;
}

export function collectRecentSessionStats(days: number): Promise<SessionStats> {
  return collectSessionStats(join(getAgentDir(), SESSIONS_DIRECTORY_NAME), Date.now() - days * MILLISECONDS_PER_DAY);
}
