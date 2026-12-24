import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { TUI_MODE } from "../../split-view/terminal-keys.ts";
import { canCleanup } from "../cleanup/schedule-cleanup.ts";
import { canonicalDirectory } from "../registry/registry-directory.ts";
import type {
  MonitoredSession,
  ReplacedSessionCleanup,
  SessionDependencies,
  SessionMonitorState,
} from "./monitor-state.ts";
import { publishSessionMonitor } from "./publish-session.ts";

interface SessionSwitch {
  readonly state: SessionMonitorState;
  readonly ctx: ExtensionContext;
  readonly dependencies: SessionDependencies;
  readonly select: (session: MonitoredSession) => Promise<boolean>;
}

async function scheduleReplacedSessionCleanup(replaced: ReplacedSessionCleanup): Promise<void> {
  const { state, ctx, dependencies, session } = replaced;
  if (session.latest.state === "absent" || state.historyEver) return;
  const latest = session.latest.value;
  const cleanupCheck = { row: latest, ctx, compacting: state.compacting, userBash: state.userBash };
  if (!canCleanup(cleanupCheck)) return;
  const cancel = await dependencies.scheduleCleanup({ ...latest, cleanupSafe: true }, session.socket);
  if (!state.historyEver && canCleanup(cleanupCheck)) ctx.shutdown();
  else cancel();
}

async function switchSession(sessionSwitch: SessionSwitch): Promise<void> {
  const { state, ctx, dependencies, select } = sessionSwitch;
  if (state.open) return;
  if (ctx.mode !== TUI_MODE || state.session.state === "absent") {
    ctx.ui.notify("Sessions require an interactive Pi session inside Herdr", "warning");
    return;
  }
  const session = state.session.value;
  state.open = true;
  try {
    session.context = ctx;
    await publishSessionMonitor(state);
    if (await select(session)) {
      await publishSessionMonitor(state);
      await scheduleReplacedSessionCleanup({ state, ctx, dependencies, session });
    }
  } catch (error) {
    ctx.ui.notify(`Session operation failed: ${String(error)}`, "error");
  } finally {
    state.open = false;
  }
}

export function createProjectSession(
  state: SessionMonitorState,
  ctx: ExtensionContext,
  dependencies: SessionDependencies,
): Promise<void> {
  return switchSession({
    state,
    ctx,
    dependencies,
    select: async (session) => {
      const project = await canonicalDirectory(ctx.cwd, ctx.cwd);
      await session.herdr.create(project, session.pane);
      return true;
    },
  });
}

export function showSessionMenu(
  state: SessionMonitorState,
  ctx: ExtensionContext,
  dependencies: SessionDependencies,
): Promise<void> {
  return switchSession({
    state,
    ctx,
    dependencies,
    select: async (session) => {
      const selection = await dependencies.selectSession(ctx, session.registry);
      if (selection === "cancel") return false;
      if (selection === "new") {
        const project = await dependencies.selectProject(ctx, session.registry);
        if (!project.selected) return false;
        await session.herdr.create(project.path, session.pane);
        return true;
      }
      await session.herdr.focus(selection);
      return selection.identity !== session.identity && selection.pane !== session.pane.pane;
    },
  });
}
