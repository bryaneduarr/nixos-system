import { type TUI, TuiAltScreen } from "@earendil-works/pi-tui";
import { TOOL_HISTORY_VISIBLE_KEY } from "../../transcript/pi-hook-keys.ts";
import type { ValueState } from "../../values/value-state.ts";

export const ACTIVITY_SUMMARY_ENTRY = "harness-activity-summary";
export const ACTIVITY_WIDGET_KEY = "harness-activity";
export const ACTIVITY_COMPLETION_ENTRY = "harness-activity-completion";
const NEVER_AWAY_FROM_LATEST: TranscriptScroll = { isAwayFromLatest: () => false };
export const VISIBILITY_SHORTCUT = "alt+v";

interface ActivitySummaryState {
  setProgress(working: boolean, frame: number): void;
  isWorking(): boolean;
  currentFrame(): number;
  completion(messageNumber: number): ValueState<number>;
  setCompletion(messageNumber: number, completedAt: number): void;
  clearCompletions(): void;
}

export interface TranscriptScroll {
  isAwayFromLatest(): boolean;
}

interface ActivityVisibility {
  reset(): void;
  setAgentWorking(working: boolean): void;
  isVisible(): boolean;
  toggle(): void;
}

function createActivitySummaryState(): ActivitySummaryState {
  const completions = new Map<number, number>();
  let working = false;
  let frame = 0;

  return {
    setProgress(nextWorking, nextFrame) {
      working = nextWorking;
      frame = nextFrame;
    },
    isWorking: () => working,
    currentFrame: () => frame,
    completion(messageNumber) {
      const completedAt = completions.get(messageNumber);
      return completedAt === undefined ? { state: "absent" } : { state: "present", value: completedAt };
    },
    setCompletion(messageNumber, completedAt) {
      completions.set(messageNumber, completedAt);
    },
    clearCompletions() {
      completions.clear();
    },
  };
}

export function readTranscriptScroll(tui: TUI): TranscriptScroll {
  if (!(tui instanceof TuiAltScreen)) return NEVER_AWAY_FROM_LATEST;
  return { isAwayFromLatest: () => !tui.isFollowingOutput };
}

function createActivityVisibility(): ActivityVisibility {
  let agentWorking = false;
  let workingOverride: ValueState<boolean> = { state: "absent" };
  let idleOverride: ValueState<boolean> = { state: "absent" };

  const isVisible = (): boolean => {
    const override = agentWorking ? workingOverride : idleOverride;
    return override.state === "present" ? override.value : agentWorking;
  };
  const syncTranscriptVisibility = (): void => {
    Reflect.set(globalThis, TOOL_HISTORY_VISIBLE_KEY, isVisible());
  };

  syncTranscriptVisibility();

  return {
    reset() {
      agentWorking = false;
      workingOverride = { state: "absent" };
      idleOverride = { state: "absent" };
      syncTranscriptVisibility();
    },
    setAgentWorking(working) {
      agentWorking = working;
      syncTranscriptVisibility();
    },
    isVisible,
    toggle() {
      const visible = !isVisible();
      if (agentWorking) {
        workingOverride = { state: "present", value: visible };
      } else {
        idleOverride = { state: "present", value: visible };
      }
      syncTranscriptVisibility();
    },
  };
}

export const activitySummaryState: ActivitySummaryState = createActivitySummaryState();
export const activityVisibility: ActivityVisibility = createActivityVisibility();
