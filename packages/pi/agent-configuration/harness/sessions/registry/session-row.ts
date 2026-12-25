import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { type Static, Type } from "typebox";
import { Value } from "typebox/value";
import { PANE_ID_PATTERN, TAB_ID_PATTERN, WORKSPACE_ID_PATTERN } from "../herdr/herdr-command.ts";
import {
  ABSOLUTE_PATH_PATTERN,
  isSessionIdentity,
  processStartIdentity,
  SESSION_IDENTITY_PATTERN,
  SESSION_STALE_MS,
} from "../session-environment.ts";
import {
  LIVE_SESSION_FILE_PATTERN,
  LIVE_SESSION_SUFFIX,
  prepareRegistryDirectory,
  RESERVATION_SUFFIX,
} from "./registry-directory.ts";

export const USAGE_STATE_MEASURED = "measured";
export const USAGE_STATE_TOKENS_UNKNOWN = "tokens-unknown";
export const USAGE_STATE_UNAVAILABLE = "unavailable";

const SessionContextSchema = Type.Union([
  Type.Object({
    usageState: Type.Literal(USAGE_STATE_MEASURED),
    tokens: Type.Number({ minimum: 0 }),
    percent: Type.Number({ minimum: 0 }),
    contextWindow: Type.Number({ exclusiveMinimum: 0 }),
  }),
  Type.Object({
    usageState: Type.Literal(USAGE_STATE_TOKENS_UNKNOWN),
    contextWindow: Type.Number({ exclusiveMinimum: 0 }),
  }),
  Type.Object({
    usageState: Type.Literal(USAGE_STATE_UNAVAILABLE),
  }),
]);

const SessionStatusSchema = Type.Union([Type.Literal("working"), Type.Literal("draft"), Type.Literal("idle")]);

const SessionRowSchema = Type.Object({
  identity: Type.String({ pattern: SESSION_IDENTITY_PATTERN.source }),
  pid: Type.Integer({ minimum: 1 }),
  processStart: Type.String(),
  updatedAt: Type.Number(),
  cwd: Type.String({ pattern: ABSOLUTE_PATH_PATTERN.source }),
  pane: Type.String({ pattern: PANE_ID_PATTERN.source }),
  tab: Type.String({ pattern: TAB_ID_PATTERN.source }),
  workspace: Type.String({ pattern: WORKSPACE_ID_PATTERN.source }),
  sessionId: Type.String(),
  name: Type.String(),
  branch: Type.String(),
  context: SessionContextSchema,
  status: SessionStatusSchema,
  owned: Type.Boolean(),
  historyEver: Type.Boolean(),
  cleanupSafe: Type.Boolean(),
});

export type LiveSession = Static<typeof SessionRowSchema>;

type SessionStatus = Static<typeof SessionStatusSchema>;

export type SessionContext = Static<typeof SessionContextSchema>;

export interface SessionListing {
  readonly list: () => Promise<readonly LiveSession[]>;
}

type SessionRowParse = { readonly valid: true; readonly row: LiveSession } | { readonly valid: false };

export function parseSessionRow(rawRow: unknown): SessionRowParse {
  if (!Value.Check(SessionRowSchema, rawRow)) return { valid: false };
  const isPaneInWorkspace = rawRow.pane.startsWith(`${rawRow.workspace}:`);
  const isTabInWorkspace = rawRow.tab.startsWith(`${rawRow.workspace}:`);
  if (!isPaneInWorkspace || !isTabInWorkspace) return { valid: false };
  return { valid: true, row: rawRow };
}

export async function removeSessionRow(directory: string, identity: string, preserveName: boolean): Promise<void> {
  if (!isSessionIdentity(identity)) return;
  await rm(join(directory, `${identity}${LIVE_SESSION_SUFFIX}`), { force: true });
  if (!preserveName) await rm(join(directory, `${identity}${RESERVATION_SUFFIX}`), { force: true });
}

async function isRunningProcess(row: LiveSession): Promise<boolean> {
  try {
    process.kill(row.pid, 0);
    return row.processStart !== "" && row.processStart === (await processStartIdentity(row.pid));
  } catch {
    return false;
  }
}

export async function readRunningSessions(directory: string): Promise<LiveSession[]> {
  await prepareRegistryDirectory(directory);
  const runningSessions: LiveSession[] = [];
  for (const file of await readdir(directory)) {
    if (!LIVE_SESSION_FILE_PATTERN.test(file)) continue;
    try {
      const parsed = parseSessionRow(JSON.parse(await readFile(join(directory, file), "utf8")));
      if (!parsed.valid || `${parsed.row.identity}${LIVE_SESSION_SUFFIX}` !== file) continue;
      const row = parsed.row;
      if (!(await isRunningProcess(row))) {
        await removeSessionRow(directory, row.identity, false);
        continue;
      }
      runningSessions.push(row);
    } catch {}
  }
  return runningSessions.sort((a, b) => a.cwd.localeCompare(b.cwd) || a.name.localeCompare(b.name));
}

export async function listLiveSessions(directory: string, now: number): Promise<LiveSession[]> {
  const runningSessions = await readRunningSessions(directory);
  return runningSessions.filter((row) => now - row.updatedAt <= SESSION_STALE_MS);
}

export function sessionStatus(working: boolean, editor: string): SessionStatus {
  if (working) return "working";
  if (editor.length > 0) return "draft";
  return "idle";
}
