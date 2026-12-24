import { type Static, Type } from "typebox";
import { isObjectRecord } from "../../values/value-state.ts";
import { PANE_ID_PATTERN, TAB_ID_PATTERN, WORKSPACE_ID_PATTERN } from "../herdr/herdr-command.ts";
import { ABSOLUTE_PATH_PATTERN } from "../session-environment.ts";

export const EXPLICIT_EXIT_MODE = "explicit-exit";
export const EXIT_COMMAND_DESCRIPTION = "Exit Pi and safely close its Herdr pane";
export const EXIT_SHORTCUT = "ctrl+alt+q";
export const CANNOT_PROVE_SHELL_MESSAGE = "Herdr cannot prove this Pi process belongs to the current shell pane";
export const EXIT_STATE_KEY = "pi.harness.explicitExit";
export const EXIT_COMMAND_NAME = "exit";
export const EXIT_CONFIRM_TITLE = "Exit Pi?";
const NON_EMPTY_TEXT_PATTERN = /[\s\S]/;
export const SHELL_NAME_PATTERN = /^(?:bash|zsh|fish|sh|dash|nu)$/;

export const ExitTargetSchema = Type.Object({
  mode: Type.Literal(EXPLICIT_EXIT_MODE),
  socket: Type.String({ pattern: ABSOLUTE_PATH_PATTERN.source }),
  pane: Type.String({ pattern: PANE_ID_PATTERN.source }),
  tab: Type.String({ pattern: TAB_ID_PATTERN.source }),
  workspace: Type.String({ pattern: WORKSPACE_ID_PATTERN.source }),
  pid: Type.Integer({ minimum: 1 }),
  processStart: Type.String(),
  shellPid: Type.Integer({ minimum: 1 }),
  shellStart: Type.String(),
});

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

export type ExitTarget = Static<typeof ExitTargetSchema>;

function isTextMatching(candidate: unknown, pattern: RegExp): candidate is string {
  return typeof candidate === "string" && pattern.test(candidate);
}

function isPositiveSafeInteger(candidate: unknown): candidate is number {
  return typeof candidate === "number" && Number.isSafeInteger(candidate) && candidate >= 1;
}

export function isExplicitExitTarget(candidate: unknown): candidate is ExitTarget {
  if (!isObjectRecord(candidate)) return false;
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
  if (!isObjectRecord(candidate)) return false;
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
