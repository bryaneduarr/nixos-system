import { isObjectRecord, isUnknownArray } from "../../values/value-state.ts";
import {
  HERDR_PANE_CLOSE,
  HERDR_PANE_GET,
  HERDR_PANE_PROCESS_INFO,
  HERDR_TAB_GET,
  type HerdrCommand,
  PANE_CLOSE_POLL_ATTEMPTS,
  PROCESS_EXIT_POLL_ATTEMPTS,
  WORKER_POLL_INTERVAL_MS,
} from "../herdr/herdr-command.ts";
import { MISSING_FILE_CODE, NO_SUCH_PROCESS_CODE } from "../registry/registry-directory.ts";
import { hasErrorCode } from "../session-environment.ts";
import { SHELL_NAME_PATTERN } from "./cleanup-target.ts";

type ProcessOutcome = "running" | "exited" | "untrusted";

export interface PaneCloseDependencies {
  readonly command: HerdrCommand;
  readonly identity: (pid: number) => Promise<string>;
  readonly wait: (milliseconds: number) => Promise<void>;
}

type ShellCheck =
  | { readonly required: true; readonly pid: number; readonly start: string }
  | { readonly required: false };

export interface PaneCloseTarget {
  readonly pid: number;
  readonly processStart: string;
  readonly pane: string;
  readonly tab: string;
  readonly workspace: string;
  readonly shell: ShellCheck;
}

interface PaneInspection {
  readonly tab: unknown;
  readonly pane: unknown;
  readonly processInfo: unknown;
}

async function readProcessOutcome(
  target: PaneCloseTarget,
  identity: (pid: number) => Promise<string>,
): Promise<ProcessOutcome> {
  try {
    return (await identity(target.pid)) === target.processStart ? "running" : "untrusted";
  } catch (error) {
    return hasErrorCode(error, MISSING_FILE_CODE) || hasErrorCode(error, NO_SUCH_PROCESS_CODE) ? "exited" : "untrusted";
  }
}

async function waitForProcessExit(target: PaneCloseTarget, dependencies: PaneCloseDependencies): Promise<boolean> {
  for (let attempt = 0; attempt < PROCESS_EXIT_POLL_ATTEMPTS; attempt++) {
    const outcome = await readProcessOutcome(target, dependencies.identity);
    if (outcome !== "running") return outcome === "exited";
    await dependencies.wait(WORKER_POLL_INTERVAL_MS);
  }
  return false;
}

export function dedicatedShell(target: PaneCloseTarget, inspection: PaneInspection): boolean {
  const { tab, pane, processInfo } = inspection;
  if (!isObjectRecord(tab) || !isObjectRecord(pane) || !isObjectRecord(processInfo)) return false;
  const isTabOfTarget = tab.tab_id === target.tab && tab.workspace_id === target.workspace;
  const isPaneOfTarget =
    pane.pane_id === target.pane && pane.tab_id === target.tab && pane.workspace_id === target.workspace;
  const hasNoAgent = !pane.agent && !pane.agent_session;
  const isProcessInfoOfPane = processInfo.pane_id === target.pane;
  if (!isTabOfTarget || !isPaneOfTarget || !hasNoAgent || !isProcessInfoOfPane) return false;
  if (target.shell.required && processInfo.shell_pid !== target.shell.pid) return false;
  const processes = processInfo.foreground_processes;
  if (!isUnknownArray(processes) || processes.length !== 1) return false;
  const shell: unknown = processes[0];
  if (!isObjectRecord(shell)) return false;
  return shell.pid === processInfo.shell_pid && typeof shell.name === "string" && SHELL_NAME_PATTERN.test(shell.name);
}

async function inspectPane(target: PaneCloseTarget, command: HerdrCommand): Promise<PaneInspection> {
  const tab = (await command([...HERDR_TAB_GET, target.tab])).tab;
  const pane = (await command([...HERDR_PANE_GET, target.pane])).pane;
  const processInfo = (await command([...HERDR_PANE_PROCESS_INFO, target.pane])).process_info;
  return { tab, pane, processInfo };
}

async function isShellStillOwner(
  shellPid: number,
  shellStart: string,
  dependencies: PaneCloseDependencies,
): Promise<boolean> {
  try {
    return (await dependencies.identity(shellPid)) === shellStart;
  } catch {
    return false;
  }
}

async function confirmAndClose(target: PaneCloseTarget, dependencies: PaneCloseDependencies): Promise<boolean> {
  if (!dedicatedShell(target, await inspectPane(target, dependencies.command))) return false;
  const isShellOwnerVerified =
    !target.shell.required || (await isShellStillOwner(target.shell.pid, target.shell.start, dependencies));
  if (!isShellOwnerVerified) return false;
  await dependencies.command([...HERDR_PANE_CLOSE, target.pane]);
  return true;
}

async function closeDedicatedPane(target: PaneCloseTarget, dependencies: PaneCloseDependencies): Promise<boolean> {
  for (let attempt = 0; attempt < PANE_CLOSE_POLL_ATTEMPTS; attempt++) {
    if (dedicatedShell(target, await inspectPane(target, dependencies.command))) {
      return confirmAndClose(target, dependencies);
    }
    await dependencies.wait(WORKER_POLL_INTERVAL_MS);
  }
  return false;
}

export async function closeAfterExit(target: PaneCloseTarget, dependencies: PaneCloseDependencies): Promise<boolean> {
  const hasExited = await waitForProcessExit(target, dependencies);
  if (!hasExited) return false;
  return closeDedicatedPane(target, dependencies);
}

export function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
