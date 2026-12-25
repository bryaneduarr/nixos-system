import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { inspectRequestStore } from "../../inspector/inspect-request.ts";
import type { ValueState } from "../../values/value-state.ts";
import { activityStore } from "../activity-store.ts";
import { hydrateFromSession, restoreCompletions } from "../hydrate-session.ts";
import { countMessageEntries } from "../parsing/assistant-content.ts";
import { ActivitySummary } from "../summary/activity-summary.ts";
import {
  ACTIVITY_COMPLETION_ENTRY,
  ACTIVITY_SUMMARY_ENTRY,
  ACTIVITY_WIDGET_KEY,
  activitySummaryState,
  activityVisibility,
  readTranscriptScroll,
  VISIBILITY_SHORTCUT,
} from "../summary/summary-state.ts";
import { SPINNER_TICK_MS } from "../summary/summary-text.ts";
import { createAssistantMessageRecorder, installAssistantMessageEvents } from "./assistant-events.ts";
import { installActivityInspectorEvents, installToolActivityEvents } from "./tool-events.ts";

export interface ActivityPublisher {
  publish(ctx: ExtensionContext): void;
  touch(ctx: ExtensionContext): void;
  setWorking(working: boolean): void;
  startTicker(): void;
  resetWork(): void;
  stopWork(): void;
  close(ctx: ExtensionContext): void;
}

function createActivityPublisher(): ActivityPublisher {
  let currentContext: ValueState<ExtensionContext> = { state: "absent" };
  let working = false;
  let frame = 0;
  let ticker: ValueState<ReturnType<typeof setInterval>> = { state: "absent" };

  const publish = (ctx: ExtensionContext): void => {
    if (ctx.mode !== "tui") return;
    activitySummaryState.setProgress(working, frame);
    const messageNumber = countMessageEntries();
    ctx.ui.setWidget(
      ACTIVITY_WIDGET_KEY,
      messageNumber > 0
        ? (tui, theme) => new ActivitySummary({ messageNumber }, theme, readTranscriptScroll(tui))
        : undefined,
      { placement: "aboveEditor" },
    );
  };
  const stopTicker = (): void => {
    if (ticker.state === "present") clearInterval(ticker.value);
    ticker = { state: "absent" };
  };
  const stopWork = (): void => {
    working = false;
    stopTicker();
    activitySummaryState.setProgress(working, frame);
  };

  return {
    publish,
    touch(ctx) {
      currentContext = { state: "present", value: ctx };
      inspectRequestStore.setContext(ctx);
      publish(ctx);
    },
    setWorking(nextWorking) {
      working = nextWorking;
    },
    startTicker() {
      if (ticker.state === "present") return;
      ticker = {
        state: "present",
        value: setInterval(() => {
          frame++;
          if (currentContext.state === "present") publish(currentContext.value);
        }, SPINNER_TICK_MS),
      };
    },
    resetWork() {
      frame = 0;
      stopWork();
    },
    stopWork,
    close(ctx) {
      stopWork();
      currentContext = { state: "absent" };
      ctx.ui.setWidget(ACTIVITY_WIDGET_KEY, undefined);
    },
  };
}

export function installActivityEvents(pi: ExtensionAPI): void {
  const publisher = createActivityPublisher();
  const assistantRecorder = createAssistantMessageRecorder();

  const showCurrentBranch = (ctx: ExtensionContext): void => {
    assistantRecorder.reset();
    hydrateFromSession(ctx);
    activitySummaryState.clearCompletions();
    publisher.resetWork();
    restoreCompletions(ctx);
    publisher.touch(ctx);
  };

  pi.registerEntryRenderer(ACTIVITY_SUMMARY_ENTRY, () => undefined);
  installAssistantMessageEvents(pi, publisher, assistantRecorder);
  installToolActivityEvents(pi, publisher.touch, publisher.publish);
  installActivityInspectorEvents(pi, publisher.touch);

  pi.on("session_start", (_event, ctx) => {
    activityVisibility.reset();
    if (ctx.mode === "tui") ctx.ui.setHiddenThinkingLabel("");
    showCurrentBranch(ctx);
  });

  pi.on("session_tree", (_event, ctx) => showCurrentBranch(ctx));

  pi.on("agent_start", (_event, ctx) => {
    activityVisibility.setAgentWorking(true);
    publisher.setWorking(true);
    publisher.touch(ctx);
    publisher.startTicker();
    activityStore.setPhase("thinking");
    activityStore.setAssistantText({ thinking: "", thinkingRedacted: false, response: "", updatedAt: Date.now() });
  });

  pi.on("agent_settled", (_event, ctx) => {
    publisher.touch(ctx);
    activityVisibility.setAgentWorking(false);
    publisher.stopWork();
    const messageNumber = countMessageEntries();
    if (messageNumber > 0) {
      const completedAt = Date.now();
      activitySummaryState.setCompletion(messageNumber, completedAt);
      pi.appendEntry(ACTIVITY_COMPLETION_ENTRY, { messageNumber, completedAt });
    }
    activityStore.setPhase("idle");
    publisher.publish(ctx);
  });

  pi.registerShortcut(VISIBILITY_SHORTCUT, {
    description: "Show or hide harness tool history",
    handler: (ctx) => {
      activityVisibility.toggle();
      publisher.publish(ctx);
    },
  });

  pi.on("session_shutdown", (_event, ctx) => {
    publisher.close(ctx);
    activityVisibility.reset();
  });
}
