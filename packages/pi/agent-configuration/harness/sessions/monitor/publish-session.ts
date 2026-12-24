import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { canCleanup } from "../cleanup/schedule-cleanup.ts";
import type { SessionReportSource } from "../herdr/herdr-sessions.ts";
import {
  type LiveSession,
  type SessionContext,
  sessionStatus,
  USAGE_STATE_MEASURED,
  USAGE_STATE_TOKENS_UNKNOWN,
  USAGE_STATE_UNAVAILABLE,
} from "../registry/session-row.ts";
import {
  NO_GIT_BRANCH,
  PI_MANAGED_SESSION_VARIABLE,
  processStartIdentity,
  usedSessionIdentities,
} from "../session-environment.ts";
import {
  BRANCH_REFRESH_INTERVAL_MS,
  CONVERSATION_ENTRY_TYPES,
  CONVERSATION_MESSAGE_ROLES,
  GIT_COMMAND_TIMEOUT_MS,
  type MonitoredSession,
  type SessionMonitorState,
} from "./monitor-state.ts";

const execute = promisify(execFile);

interface SessionReport {
  readonly session: MonitoredSession;
  readonly row: LiveSession;
  readonly ctx: ExtensionContext;
}

interface SessionRowBuild {
  readonly state: SessionMonitorState;
  readonly session: MonitoredSession;
  readonly ctx: ExtensionContext;
  readonly name: string;
}

async function applySessionName(session: MonitoredSession, name: string): Promise<void> {
  const isAlreadyNamed = session.named.state === "present" && session.named.value === name;
  if (isAlreadyNamed) return;
  if (await session.herdr.name(session.pane, name)) session.named = { state: "present", value: name };
}

function isSessionWorking(ctx: ExtensionContext, compacting: boolean): boolean {
  const isAgentBusy = !ctx.isIdle();
  const hasQueuedMessages = ctx.hasPendingMessages();
  const hasActiveSignal = ctx.signal !== undefined;
  return isAgentBusy || hasQueuedMessages || compacting || hasActiveSignal;
}

function readSessionContext(ctx: ExtensionContext): SessionContext {
  const usage = ctx.getContextUsage();
  if (!usage) return { usageState: USAGE_STATE_UNAVAILABLE };
  if (usage.tokens === null) return { usageState: USAGE_STATE_TOKENS_UNKNOWN, contextWindow: usage.contextWindow };
  if (usage.percent === null) return { usageState: USAGE_STATE_TOKENS_UNKNOWN, contextWindow: usage.contextWindow };
  return {
    usageState: USAGE_STATE_MEASURED,
    tokens: usage.tokens,
    percent: usage.percent,
    contextWindow: usage.contextWindow,
  };
}

async function buildSessionRow(build: SessionRowBuild): Promise<LiveSession> {
  const { state, session, ctx, name } = build;
  const editor = ctx.ui.getEditorText();
  const working = isSessionWorking(ctx, state.compacting);
  const processStart = await processStartIdentity(process.pid);
  return {
    identity: session.identity,
    pid: process.pid,
    updatedAt: Date.now(),
    cwd: session.cwd,
    pane: session.pane.pane,
    tab: session.pane.tab,
    workspace: session.pane.workspace,
    sessionId: ctx.sessionManager.getSessionId(),
    name,
    branch: state.branch,
    processStart,
    context: readSessionContext(ctx),
    status: sessionStatus(working, editor),
    owned: session.identity === process.env[PI_MANAGED_SESSION_VARIABLE],
    historyEver: state.historyEver,
    cleanupSafe: false,
  };
}

function hasConversationEntries(ctx: ExtensionContext): boolean {
  return ctx.sessionManager.getEntries().some((entry) => {
    if (CONVERSATION_ENTRY_TYPES.includes(entry.type)) return true;
    if (entry.type !== "message") return false;
    return CONVERSATION_MESSAGE_ROLES.includes(entry.message.role);
  });
}

export function latchSessionHistory(state: SessionMonitorState): void {
  state.historyEver = true;
  if (state.session.state === "absent") return;
  const session = state.session.value;
  if (session.latest.state === "present") session.latest.value.historyEver = true;
  usedSessionIdentities.add(session.identity);
}

async function readDetachedRevision(cwd: string): Promise<string> {
  try {
    const { stdout } = await execute("git", ["-C", cwd, "rev-parse", "--short", "HEAD"], {
      timeout: GIT_COMMAND_TIMEOUT_MS,
    });
    return `detached ${stdout.trim()}`;
  } catch {
    return NO_GIT_BRANCH;
  }
}

export async function readGitBranch(cwd: string): Promise<string> {
  try {
    const { stdout } = await execute("git", ["-C", cwd, "symbolic-ref", "--quiet", "--short", "HEAD"], {
      timeout: GIT_COMMAND_TIMEOUT_MS,
    });
    return stdout.trim() || NO_GIT_BRANCH;
  } catch {
    return readDetachedRevision(cwd);
  }
}

async function refreshSessionBranch(state: SessionMonitorState, cwd: string): Promise<void> {
  const isBranchStale = Date.now() - state.branchUpdatedAt >= BRANCH_REFRESH_INTERVAL_MS;
  if (!isBranchStale) return;
  state.branch = await readGitBranch(cwd);
  state.branchUpdatedAt = Date.now();
}

async function reportSessionIfChanged(report: SessionReport): Promise<void> {
  const { session, row, ctx } = report;
  const path = ctx.sessionManager.getSessionFile();
  const source: SessionReportSource = path ? { kind: "file", path } : { kind: "identifier" };
  const keyPrefix = `${row.sessionId}:${row.status}:`;
  const reportKey = source.kind === "file" ? `${keyPrefix}${source.path}` : keyPrefix;
  const isAlreadyReported = session.reported.state === "present" && session.reported.value === reportKey;
  if (isAlreadyReported) return;
  await session.herdr.report(row, source);
  session.reported = { state: "present", value: reportKey };
}

async function publishMonitoredRow(
  state: SessionMonitorState,
  session: MonitoredSession,
  ctx: ExtensionContext,
): Promise<void> {
  await refreshSessionBranch(state, session.cwd);
  const name = await session.registry.instanceName(session.cwd, session.identity);
  session.name = { state: "present", value: name };
  const row = await buildSessionRow({ state, session, ctx, name });
  row.cleanupSafe = canCleanup({ row, ctx, compacting: state.compacting, userBash: state.userBash });
  session.latest = { state: "present", value: row };
  await reportSessionIfChanged({ session, row, ctx });
  await session.registry.publish(row);
  await applySessionName(session, name);
}

export function publishSessionMonitor(state: SessionMonitorState): Promise<void> {
  if (state.session.state === "absent") return Promise.resolve();
  const session = state.session.value;
  if (session.publishing.state === "present") return session.publishing.value;
  const ctx = session.context;
  const hasConversation = hasConversationEntries(ctx);
  if (hasConversation) latchSessionHistory(state);
  const publishing = publishMonitoredRow(state, session, ctx).finally(() => {
    session.publishing = { state: "absent" };
  });
  session.publishing = { state: "present", value: publishing };
  return publishing;
}
