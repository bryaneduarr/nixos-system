import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { TUI_MODE } from "../../split-view/terminal-keys.ts";
import { scheduleCleanup } from "../cleanup/schedule-cleanup.ts";
import { defaultExitDependencies, installExitCommand, installExitEvents } from "../exit/exit-command.ts";
import { scopedHerdr } from "../herdr/herdr-command.ts";
import { createHerdrSessions } from "../herdr/herdr-sessions.ts";
import {
  createSessionMonitorState,
  type MonitoredSession,
  type SessionDependencies,
  type SessionMonitorState,
  SHUTDOWN_KEEPS_NAME_REASONS,
} from "../monitor/monitor-state.ts";
import { latchSessionHistory, publishSessionMonitor } from "../monitor/publish-session.ts";
import { startSessionMonitor, stopSessionMonitor } from "../monitor/session-monitor.ts";
import { createProjectSession, showSessionMenu } from "../monitor/switch-session.ts";

const SESSIONS_COMMAND_NAME = "sessions";
const SESSIONS_SHORTCUT = "ctrl+alt+s";
const SESSIONS_DESCRIPTION = "Manage live Pi sessions";
const NEW_SESSION_SHORTCUT = "ctrl+alt+n";
const NEW_SESSION_DESCRIPTION = "Start Pi in a sibling pane for the current project";

export function createDefaultSessionDependencies(): SessionDependencies {
  return {
    herdr: (registry, socket) => createHerdrSessions(registry, scopedHerdr(socket)),
    selectSession: async (ctx, registry) => (await import("../menu/session-menu.ts")).selectSession(ctx, registry),
    selectProject: async (ctx, registry) => (await import("../menu/select-project.ts")).selectProject(ctx, registry),
    scheduleCleanup,
    exit: defaultExitDependencies,
  };
}

function installSessionLifecycleEvents(
  pi: ExtensionAPI,
  state: SessionMonitorState,
  dependencies: SessionDependencies,
): void {
  pi.on("session_start", async (_event, ctx) => startSessionMonitor(state, ctx, dependencies));
  pi.on("session_shutdown", (event) => stopSessionMonitor(state, SHUTDOWN_KEEPS_NAME_REASONS.includes(event.reason)));
}

async function refreshSessionContext(state: SessionMonitorState, ctx: ExtensionContext): Promise<void> {
  if (state.session.state === "absent") return;
  state.session.value.context = ctx;
  await publishSessionMonitor(state);
}

async function notifyCompletion(session: MonitoredSession, ctx: ExtensionContext): Promise<void> {
  if (session.name.state === "absent") return;
  try {
    await session.herdr.notifyCompletion(session.name.value);
  } catch (error) {
    ctx.ui.notify(`Completion notification failed: ${String(error)}`, "warning");
  }
}

function installSessionActivityEvents(pi: ExtensionAPI, state: SessionMonitorState): void {
  pi.on("before_agent_start", async (_event, ctx) => {
    latchSessionHistory(state);
    await refreshSessionContext(state, ctx);
  });
  pi.on("message_start", async (event, ctx) => {
    if (event.message.role !== "user") return;
    latchSessionHistory(state);
    await refreshSessionContext(state, ctx);
  });
  pi.on("user_bash", () => {
    state.userBash = true;
    latchSessionHistory(state);
  });
  pi.on("agent_start", async (_event, ctx) => {
    if (state.session.state === "absent" || ctx.mode !== TUI_MODE) return;
    state.session.value.context = ctx;
    state.agentActive = true;
    await publishSessionMonitor(state);
  });
  pi.on("agent_settled", async (event, ctx) => {
    if (state.session.state === "absent" || ctx.mode !== TUI_MODE) return;
    const session = state.session.value;
    session.context = ctx;
    const shouldNotify = state.agentActive && !event.aborted;
    state.agentActive = false;
    try {
      await publishSessionMonitor(state);
    } finally {
      if (shouldNotify) await notifyCompletion(session, ctx);
    }
  });
}

function setCompacting(state: SessionMonitorState, ctx: ExtensionContext, compacting: boolean): void {
  if (state.session.state === "absent") return;
  state.compacting = compacting;
  state.session.value.context = ctx;
}

function installSessionCompactionEvents(pi: ExtensionAPI, state: SessionMonitorState): void {
  pi.on("session_before_compact", (_event, ctx) => setCompacting(state, ctx, true));
  pi.on("session_compact", (_event, ctx) => setCompacting(state, ctx, false));
  pi.on("session_compact_failed", (_event, ctx) => setCompacting(state, ctx, false));
}

function installSessionsCommand(pi: ExtensionAPI, show: (ctx: ExtensionContext) => Promise<void>): void {
  pi.registerShortcut(SESSIONS_SHORTCUT, { description: SESSIONS_DESCRIPTION, handler: show });
  pi.registerCommand(SESSIONS_COMMAND_NAME, {
    description: SESSIONS_DESCRIPTION,
    handler: async (_args, ctx) => show(ctx),
  });
}

export function installSessions(
  pi: ExtensionAPI,
  dependencies: SessionDependencies = createDefaultSessionDependencies(),
): void {
  installExitEvents(pi);
  installExitCommand(pi, dependencies.exit);
  const state = createSessionMonitorState();
  installSessionLifecycleEvents(pi, state, dependencies);
  installSessionActivityEvents(pi, state);
  installSessionCompactionEvents(pi, state);
  installSessionsCommand(pi, (ctx) => showSessionMenu(state, ctx, dependencies));
  pi.registerShortcut(NEW_SESSION_SHORTCUT, {
    description: NEW_SESSION_DESCRIPTION,
    handler: (ctx) => createProjectSession(state, ctx, dependencies),
  });
}
