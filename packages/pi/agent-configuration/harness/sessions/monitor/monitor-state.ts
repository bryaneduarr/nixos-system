import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { TUI_MODE } from "../../split-view/terminal-keys.ts";
import type { ValueState } from "../../values/value-state.ts";
import type { CleanupCancellation } from "../cleanup/schedule-cleanup.ts";
import type { ExitDependencies } from "../exit/exit-state.ts";
import type { PaneIdentity } from "../herdr/herdr-panes.ts";
import type { HerdrSessions } from "../herdr/herdr-sessions.ts";
import type { MenuSelection } from "../menu/render-session-menu.ts";
import type { ProjectSelection } from "../menu/select-project.ts";
import type { SessionRegistry } from "../registry/session-registry.ts";
import type { LiveSession } from "../registry/session-row.ts";
import { NO_GIT_BRANCH } from "../session-environment.ts";

export const CONVERSATION_ENTRY_TYPES: readonly string[] = ["compaction", "branch_summary"];
export const CONVERSATION_MESSAGE_ROLES: readonly string[] = ["user", "assistant", "toolResult", "bashExecution"];
export const PASTE_IMAGE_KEYBINDING = "app.clipboard.pasteImage";
export const SHUTDOWN_KEEPS_NAME_REASONS: readonly string[] = ["reload", "new", "resume", "fork"];
export const SESSION_REFRESH_INTERVAL_MS = 1000;
export const BRANCH_REFRESH_INTERVAL_MS = 5000;
export const GIT_COMMAND_TIMEOUT_MS = 2000;

export interface MonitoredSession {
  readonly identity: string;
  readonly cwd: string;
  readonly socket: string;
  readonly registry: SessionRegistry;
  readonly herdr: HerdrSessions;
  readonly pane: PaneIdentity;
  context: ExtensionContext;
  name: ValueState<string>;
  latest: ValueState<LiveSession>;
  reported: ValueState<string>;
  named: ValueState<string>;
  timer: ValueState<ReturnType<typeof setInterval>>;
  removeInputListener: ValueState<() => void>;
  publishing: ValueState<Promise<void>>;
}

export interface SessionMonitorState {
  historyEver: boolean;
  compacting: boolean;
  agentActive: boolean;
  userBash: boolean;
  open: boolean;
  branch: string;
  branchUpdatedAt: number;
  session: ValueState<MonitoredSession>;
}

export interface SessionDependencies {
  readonly herdr: (registry: SessionRegistry, socket: string) => HerdrSessions;
  readonly selectSession: (ctx: ExtensionContext, registry: SessionRegistry) => Promise<MenuSelection>;
  readonly selectProject: (ctx: ExtensionContext, registry: SessionRegistry) => Promise<ProjectSelection>;
  readonly scheduleCleanup: (row: LiveSession, socket: string) => Promise<CleanupCancellation>;
  readonly exit: ExitDependencies;
}

export interface ReplacedSessionCleanup {
  readonly state: SessionMonitorState;
  readonly ctx: ExtensionContext;
  readonly dependencies: SessionDependencies;
  readonly session: MonitoredSession;
}

export function canReportSession(mode: string, isHerdrEnvironment: boolean): boolean {
  return mode === TUI_MODE && isHerdrEnvironment;
}

export function createSessionMonitorState(): SessionMonitorState {
  return {
    historyEver: false,
    compacting: false,
    agentActive: false,
    userBash: false,
    open: false,
    branch: NO_GIT_BRANCH,
    branchUpdatedAt: 0,
    session: { state: "absent" },
  };
}
