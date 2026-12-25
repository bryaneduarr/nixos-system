import { realpath } from "node:fs/promises";
import type { ExtensionContext, ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { isRecord, isUnknownArray } from "../../values/value-state.ts";
import { EXPLICIT_EXIT_MODE, type ExitTarget } from "../cleanup/cleanup-target.ts";
import type { CleanupCancellation } from "../cleanup/schedule-cleanup.ts";
import {
  HERDR_PANE_CURRENT,
  HERDR_PANE_GET,
  HERDR_PANE_PROCESS_INFO,
  type HerdrCommand,
} from "../herdr/herdr-command.ts";
import { type PaneIdentity, paneIdentity } from "../herdr/herdr-panes.ts";
import {
  ABSOLUTE_PATH_PATTERN,
  HERDR_API_SOCKET_VARIABLE,
  HERDR_SOCKET_PATH_VARIABLE,
  processStartIdentity,
} from "../session-environment.ts";

const CANNOT_PROVE_SHELL_MESSAGE = "Herdr cannot prove this Pi process belongs to the current shell pane";
const EXIT_CONFIRM_TITLE = "Exit Pi?";
const EXIT_STATE_SYMBOL = Symbol.for("pi.harness.explicitExit");

interface ScheduledCleanup {
  readonly scheduled: true;
  readonly cancel: CleanupCancellation;
}

export interface UnscheduledCleanup {
  readonly scheduled: false;
}

export type ExitCancellation = ScheduledCleanup | UnscheduledCleanup;

export interface ExitContext {
  readonly mode: string;
  readonly signal: ExtensionContext["signal"];
  readonly isIdle: () => boolean;
  readonly hasPendingMessages: () => boolean;
  readonly abort: () => void;
  readonly shutdown: () => void;
  readonly ui: Pick<ExtensionUIContext, "confirm" | "getEditorText" | "notify">;
}

export interface ExitDependencies {
  readonly command: (socket: string) => HerdrCommand;
  readonly schedule: (target: ExitTarget) => Promise<CleanupCancellation>;
}

export interface ExitShutdownEvent {
  readonly reason: string;
}

export interface ExitEventsApi {
  readonly on: (event: "session_shutdown", handler: (event: ExitShutdownEvent) => void) => unknown;
}

interface ExitState {
  generation: number;
  busy: boolean;
  requested: boolean;
  cancellation: ExitCancellation;
}

export async function confirmAdditionalDiscard(ctx: ExitContext, reasons: readonly string[]): Promise<boolean> {
  if (reasons.length === 0) return true;
  return ctx.ui.confirm(EXIT_CONFIRM_TITLE, `Also discard ${reasons.join(", ")}?`);
}

export async function confirmExit(ctx: ExitContext, reasons: readonly string[]): Promise<boolean> {
  if (reasons.length === 0) return true;
  return ctx.ui.confirm(EXIT_CONFIRM_TITLE, `Discard ${reasons.join(", ")}? The saved conversation is kept.`);
}

export function listDiscardReasons(ctx: ExitContext): string[] {
  const reasons: string[] = [];
  if (!ctx.isIdle() || ctx.signal) reasons.push("active work");
  if (ctx.hasPendingMessages()) reasons.push("pending messages");
  if (ctx.ui.getEditorText() !== "") reasons.push("the editor draft");
  return reasons;
}

function isExitCancellation(candidate: unknown): candidate is ExitCancellation {
  if (!isRecord(candidate)) return false;
  if (candidate.scheduled === false) return true;
  return candidate.scheduled === true && typeof candidate.cancel === "function";
}

function isExitState(candidate: unknown): candidate is ExitState {
  if (!isRecord(candidate)) return false;
  const hasCounters = typeof candidate.generation === "number";
  const hasFlags = typeof candidate.busy === "boolean" && typeof candidate.requested === "boolean";
  return hasCounters && hasFlags && isExitCancellation(candidate.cancellation);
}

export function readExitState(): ExitState {
  const existing: unknown = Reflect.get(globalThis, EXIT_STATE_SYMBOL);
  if (isExitState(existing)) return existing;
  const created: ExitState = { generation: 0, busy: false, requested: false, cancellation: { scheduled: false } };
  Reflect.set(globalThis, EXIT_STATE_SYMBOL, created);
  return created;
}

function isSamePane(first: PaneIdentity, second: PaneIdentity): boolean {
  return first.pane === second.pane && first.tab === second.tab && first.workspace === second.workspace;
}

function readShellPid(processInfo: unknown, pane: string): number {
  if (!isRecord(processInfo)) throw new Error(CANNOT_PROVE_SHELL_MESSAGE);
  const shellPid = processInfo.shell_pid;
  if (typeof shellPid !== "number") throw new Error(CANNOT_PROVE_SHELL_MESSAGE);
  const processes = processInfo.foreground_processes;
  const isPaneProcessInfo = processInfo.pane_id === pane;
  const hasValidShellPid = Number.isSafeInteger(shellPid) && shellPid >= 1;
  const isNotPiProcess = shellPid !== process.pid;
  const runsPiProcess =
    isUnknownArray(processes) &&
    processes.some((foregroundProcess) => isRecord(foregroundProcess) && foregroundProcess.pid === process.pid);
  if (!isPaneProcessInfo || !hasValidShellPid || !isNotPiProcess || !runsPiProcess) {
    throw new Error(CANNOT_PROVE_SHELL_MESSAGE);
  }
  return shellPid;
}

export async function captureExitTarget(socket: string, command: HerdrCommand): Promise<ExitTarget> {
  if (!ABSOLUTE_PATH_PATTERN.test(socket)) throw new Error("Herdr socket must be an absolute path");
  const current = paneIdentity((await command(HERDR_PANE_CURRENT)).pane);
  const pane = paneIdentity((await command([...HERDR_PANE_GET, current.pane])).pane);
  if (!isSamePane(pane, current)) throw new Error("Current pane changed");
  const shellPid = readShellPid((await command([...HERDR_PANE_PROCESS_INFO, current.pane])).process_info, current.pane);
  const processStart = await processStartIdentity(process.pid);
  const shellStart = await processStartIdentity(shellPid);
  if (!processStart || !shellStart) throw new Error("Process start identities are unavailable");
  const recheckedPane = paneIdentity((await command(HERDR_PANE_CURRENT)).pane);
  if (!isSamePane(recheckedPane, current)) throw new Error("Current pane changed");
  return {
    ...current,
    mode: EXPLICIT_EXIT_MODE,
    socket,
    pid: process.pid,
    processStart,
    shellPid,
    shellStart,
  };
}

export async function scheduleHerdrExit(dependencies: ExitDependencies): Promise<ScheduledCleanup> {
  const socketPath = process.env[HERDR_SOCKET_PATH_VARIABLE] || process.env[HERDR_API_SOCKET_VARIABLE];
  if (!socketPath) throw new Error("Herdr did not provide a socket");
  const socket = await realpath(socketPath);
  const target = await captureExitTarget(socket, dependencies.command(socket));
  return { scheduled: true, cancel: await dependencies.schedule(target) };
}
