import type { KeyId } from "@earendil-works/pi-tui";
import { TUI_MODE } from "../../split-view/terminal-keys.ts";
import { launchCleanupWorker } from "../cleanup/schedule-cleanup.ts";
import { scopedHerdr } from "../herdr/herdr-command.ts";
import { HERDR_ENVIRONMENT_VARIABLE } from "../session-environment.ts";
import {
  confirmAdditionalDiscard,
  confirmExit,
  type ExitCancellation,
  type ExitContext,
  type ExitDependencies,
  type ExitEventsApi,
  listDiscardReasons,
  readExitState,
  scheduleHerdrExit,
  type UnscheduledCleanup,
} from "./exit-state.ts";

const EXIT_COMMAND_NAME = "exit";
const EXIT_COMMAND_DESCRIPTION = "Exit Pi and safely close its Herdr pane";
const EXIT_SHORTCUT = "ctrl+alt+q";

export const defaultExitDependencies: ExitDependencies = {
  command: scopedHerdr,
  schedule: launchCleanupWorker,
};

const UNSCHEDULED: UnscheduledCleanup = { scheduled: false };

export interface ExitCommandSpec {
  readonly description: string;
  readonly handler: (args: string, ctx: ExitContext) => Promise<void>;
}

export interface ExitShortcutSpec {
  readonly description: string;
  readonly handler: (ctx: ExitContext) => Promise<void>;
}

export interface ExitCommandApi {
  readonly registerCommand: (name: string, spec: ExitCommandSpec) => void;
  readonly registerShortcut: (shortcut: KeyId, spec: ExitShortcutSpec) => void;
}

async function runExplicitExit(ctx: ExitContext, dependencies: ExitDependencies): Promise<void> {
  const state = readExitState();
  if (state.busy || state.requested) return;
  if (ctx.mode !== TUI_MODE) {
    ctx.ui.notify("/exit requires interactive Pi", "warning");
    return;
  }
  state.busy = true;
  const generation = state.generation;
  const isStale = (): boolean => generation !== state.generation;
  let cancellation: ExitCancellation = UNSCHEDULED;
  const cancelScheduledCleanup = (): void => {
    if (cancellation.scheduled) cancellation.cancel();
  };
  try {
    const reasons = listDiscardReasons(ctx);
    if (!(await confirmExit(ctx, reasons))) return;
    if (isStale()) return;
    if (process.env[HERDR_ENVIRONMENT_VARIABLE]) cancellation = await scheduleHerdrExit(dependencies);
    if (isStale()) {
      cancelScheduledCleanup();
      return;
    }
    const changedReasons = listDiscardReasons(ctx).filter((reason) => !reasons.includes(reason));
    if (!(await confirmAdditionalDiscard(ctx, changedReasons))) {
      cancelScheduledCleanup();
      return;
    }
    if (isStale()) {
      cancelScheduledCleanup();
      return;
    }
    state.cancellation = cancellation;
    if (cancellation.scheduled) {
      ctx.ui.notify(
        "Exiting Pi. If the pane stays open, the helper could not verify safe closure. Check its processes before closing it manually.",
        "info",
      );
    }
    state.requested = true;
    ctx.shutdown();
    ctx.abort();
  } catch (error) {
    cancelScheduledCleanup();
    if (isStale()) return;
    state.cancellation = UNSCHEDULED;
    state.requested = false;
    ctx.ui.notify(
      `Exit cancelled: ${String(error)}. Check the Herdr socket and pane process information, then retry /exit. Use Pi's built-in Ctrl+D to exit without closing the pane.`,
      "error",
    );
  } finally {
    if (!isStale()) state.busy = false;
  }
}

export function installExitCommand(pi: ExitCommandApi, dependencies: ExitDependencies): void {
  const exit = (ctx: ExitContext): Promise<void> => runExplicitExit(ctx, dependencies);
  pi.registerCommand(EXIT_COMMAND_NAME, {
    description: EXIT_COMMAND_DESCRIPTION,
    handler: async (_args, ctx) => exit(ctx),
  });
  pi.registerShortcut(EXIT_SHORTCUT, { description: EXIT_COMMAND_DESCRIPTION, handler: exit });
}

export function installExitEvents(pi: ExitEventsApi): void {
  pi.on("session_shutdown", (event) => {
    if (event.reason === "quit") return;
    const state = readExitState();
    state.generation++;
    if (state.cancellation.scheduled) state.cancellation.cancel();
    state.cancellation = { scheduled: false };
    state.busy = false;
    state.requested = false;
  });
}
