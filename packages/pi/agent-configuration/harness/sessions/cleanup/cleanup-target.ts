import { isRecord } from "../../values/value-state.ts";
import { PANE_ID_PATTERN, TAB_ID_PATTERN, WORKSPACE_ID_PATTERN } from "../herdr/herdr-command.ts";
import { ABSOLUTE_PATH_PATTERN } from "../session-environment.ts";

export const EXPLICIT_EXIT_MODE = "explicit-exit";
const NON_EMPTY_TEXT_PATTERN = /[\s\S]/;
export const SHELL_NAME_PATTERN = /^(?:bash|zsh|fish|sh|dash|nu)$/;

export interface ExitTarget {
  readonly mode: typeof EXPLICIT_EXIT_MODE;
  readonly socket: string;
  readonly pane: string;
  readonly tab: string;
  readonly workspace: string;
  readonly pid: number;
  readonly processStart: string;
  readonly shellPid: number;
  readonly shellStart: string;
}

interface SessionCleanupTarget {
  readonly owned: boolean;
  readonly historyEver: boolean;
  readonly cleanupSafe: boolean;
  readonly processStart: string;
  readonly pid: number;
  readonly socket: string;
  readonly pane: string;
  readonly tab: string;
  readonly workspace: string;
}

function isTextMatching(candidate: unknown, pattern: RegExp): candidate is string {
  return typeof candidate === "string" && pattern.test(candidate);
}

function isPositiveSafeInteger(candidate: unknown): candidate is number {
  return typeof candidate === "number" && Number.isSafeInteger(candidate) && candidate >= 1;
}

export function isExplicitExitTarget(candidate: unknown): candidate is ExitTarget {
  if (!isRecord(candidate)) return false;
  const isExplicitMode = candidate.mode === EXPLICIT_EXIT_MODE;
  const hasProcessStart = isTextMatching(candidate.processStart, NON_EMPTY_TEXT_PATTERN);
  const hasShellStart = isTextMatching(candidate.shellStart, NON_EMPTY_TEXT_PATTERN);
  const hasProcessId = isPositiveSafeInteger(candidate.pid);
  const hasShellProcessId = isPositiveSafeInteger(candidate.shellPid);
  const isShellOtherThanProcess = candidate.shellPid !== candidate.pid;
  const hasSocket = isTextMatching(candidate.socket, ABSOLUTE_PATH_PATTERN);
  const hasWorkspace = isTextMatching(candidate.workspace, WORKSPACE_ID_PATTERN);
  const hasPaneInWorkspace =
    hasWorkspace &&
    isTextMatching(candidate.pane, PANE_ID_PATTERN) &&
    candidate.pane.startsWith(`${candidate.workspace}:`);
  const hasTabInWorkspace =
    hasWorkspace &&
    isTextMatching(candidate.tab, TAB_ID_PATTERN) &&
    candidate.tab.startsWith(`${candidate.workspace}:`);
  return (
    isExplicitMode &&
    hasProcessStart &&
    hasShellStart &&
    hasProcessId &&
    hasShellProcessId &&
    isShellOtherThanProcess &&
    hasSocket &&
    hasPaneInWorkspace &&
    hasTabInWorkspace
  );
}

export function isSessionCleanupTarget(candidate: unknown): candidate is SessionCleanupTarget {
  if (!isRecord(candidate)) return false;
  const isOwnedSession = candidate.owned === true;
  const hasNoHistory = candidate.historyEver === false;
  const isCleanupSafe = candidate.cleanupSafe === true;
  const hasProcessStart = isTextMatching(candidate.processStart, NON_EMPTY_TEXT_PATTERN);
  const hasProcessId = isPositiveSafeInteger(candidate.pid);
  const hasSocket = isTextMatching(candidate.socket, ABSOLUTE_PATH_PATTERN);
  const hasPane = isTextMatching(candidate.pane, PANE_ID_PATTERN);
  const hasTab = isTextMatching(candidate.tab, TAB_ID_PATTERN);
  const hasWorkspace = typeof candidate.workspace === "string";
  return (
    isOwnedSession &&
    hasNoHistory &&
    isCleanupSafe &&
    hasProcessStart &&
    hasProcessId &&
    hasSocket &&
    hasPane &&
    hasTab &&
    hasWorkspace
  );
}
