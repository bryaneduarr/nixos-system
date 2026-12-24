import type { ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import type { Component } from "@earendil-works/pi-tui";
import { readToolActivity } from "../activity/tool-activity.ts";
import { THEME_ACCENT } from "../split-view/split-view-frame.ts";
import { TUI_MODE } from "../split-view/terminal-keys.ts";
import type { HarnessTool } from "../tools/harness-tools.ts";
import { extractText } from "../tools/tool-result.ts";
import { toValueState } from "../values/value-state.ts";
import { elapsedLine } from "./result-details.ts";
import {
  boxTitle,
  presentationLines,
  resultPresentation,
  resultVisualState,
  runningPresentation,
  TOOL_COLORS,
} from "./result-presentation.ts";
import { EMPTY, reuseOrCreateToolBox } from "./tool-box.ts";

interface HarnessRendererResult {
  readonly content: readonly unknown[];
}

interface RendererContext {
  readonly args: Record<string, unknown>;
  readonly toolCallId: string;
  readonly lastComponent: Component | undefined;
  readonly isPartial: boolean;
  readonly isError: boolean;
  readonly expanded: boolean;
}

interface RendererOptions {
  readonly expanded: boolean;
  readonly isPartial: boolean;
}

function runningBoxTitle(tool: HarnessTool, theme: Theme): string {
  return `${theme.fg(THEME_ACCENT, "/")} ${boxTitle(tool, theme)}`;
}

export function createHarnessRenderers(tool: HarnessTool) {
  return {
    renderShell: "self" as const,
    renderCall(args: Record<string, unknown>, theme: Theme, context: RendererContext): Component {
      if (context.isPartial === false) return EMPTY;
      const box = reuseOrCreateToolBox(toValueState(context.lastComponent), theme, TOOL_COLORS[tool]);
      box.setContent({
        title: runningBoxTitle(tool, theme),
        lines: presentationLines(runningPresentation(tool, args), theme),
        toolCall: { state: "present", value: context.toolCallId },
        color: TOOL_COLORS[tool],
        elapsedStartedAt: { state: "absent" },
      });
      return box;
    },
    renderResult(
      result: HarnessRendererResult,
      options: RendererOptions,
      theme: Theme,
      context: RendererContext,
    ): Component {
      const text = extractText(result.content);
      const state = resultVisualState({ tool, text, isPartial: options.isPartial, isError: context.isError });
      const lines = presentationLines(resultPresentation({ tool, args: context.args, text, state }), theme);
      const lookup = readToolActivity({ state: "present", value: context.toolCallId });
      if (lookup.found) lines.push(elapsedLine(lookup.entry, theme));

      const box = reuseOrCreateToolBox(toValueState(context.lastComponent), theme, TOOL_COLORS[tool]);
      box.setContent({
        title: state === "running" ? runningBoxTitle(tool, theme) : boxTitle(tool, theme),
        lines,
        toolCall: { state: "present", value: context.toolCallId },
        color: TOOL_COLORS[tool],
        elapsedStartedAt: { state: "absent" },
      });
      return box;
    },
  };
}

export function installWorkingEvents(pi: ExtensionAPI): void {
  pi.on("session_start", (_event, ctx) => {
    if (ctx.mode === TUI_MODE) {
      ctx.ui.setStatus("harness-session", undefined);
      ctx.ui.setWorkingVisible(false);
    }
  });

  pi.on("agent_start", (_event, ctx) => {
    if (ctx.mode === TUI_MODE) ctx.ui.setWorkingVisible(false);
  });
}
