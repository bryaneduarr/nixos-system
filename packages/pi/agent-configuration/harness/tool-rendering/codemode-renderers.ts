import type { Theme, ToolRendererResolver, ToolRenderers } from "@earendil-works/pi-coding-agent";
import type { Component } from "@earendil-works/pi-tui";
import { readToolActivity } from "../activity/tool-activity.ts";
import { THEME_ACCENT } from "../split-view/split-view-frame.ts";
import { CODEMODE_BOX_TITLE, CODEMODE_TOOL_NAME } from "../tools/harness-tools.ts";
import { extractText } from "../tools/tool-result.ts";
import { toValueState } from "../values/value-state.ts";
import {
  codemodePresentation,
  codemodeVisualState,
  readCodemodeCalls,
  readScriptCode,
} from "./codemode-presentation.ts";
import { elapsedLine } from "./result-details.ts";
import { presentationLines } from "./result-presentation.ts";
import { EMPTY, reuseOrCreateToolBox } from "./tool-box.ts";

export const codemodeRendererResolver: ToolRendererResolver = (toolName, next) =>
  toolName === CODEMODE_TOOL_NAME ? createCodemodeRenderers() : next();

function titleFor(theme: Theme, isRunning: boolean): string {
  const title = theme.fg("toolTitle", theme.bold(CODEMODE_BOX_TITLE));
  return isRunning ? `${theme.fg(THEME_ACCENT, "/")} ${title}` : title;
}

function createCodemodeRenderers(): ToolRenderers {
  return {
    renderShell: "self",
    renderCall(args, theme, context): Component {
      if (context.isPartial === false) return EMPTY;
      const presentation = codemodePresentation({ code: readScriptCode(args), calls: [], text: "", state: "running" });
      const box = reuseOrCreateToolBox(toValueState(context.lastComponent), theme, THEME_ACCENT);
      box.setContent({
        title: titleFor(theme, true),
        lines: presentationLines(presentation, theme),
        toolCall: { state: "present", value: context.toolCallId },
        color: THEME_ACCENT,
        elapsedStartedAt: { state: "absent" },
      });
      return box;
    },
    renderResult(result, options, theme, context): Component {
      const text = extractText(result.content);
      const state = codemodeVisualState(text, options.isPartial, context.isError);
      const calls = readCodemodeCalls(result.details);
      const lines = presentationLines(
        codemodePresentation({ code: readScriptCode(context.args), calls, text, state }),
        theme,
      );
      const lookup = readToolActivity({ state: "present", value: context.toolCallId });
      if (lookup.found) lines.push(elapsedLine(lookup.entry, theme));

      const box = reuseOrCreateToolBox(toValueState(context.lastComponent), theme, THEME_ACCENT);
      box.setContent({
        title: titleFor(theme, state === "running"),
        lines,
        toolCall: { state: "present", value: context.toolCallId },
        color: THEME_ACCENT,
        elapsedStartedAt: { state: "absent" },
      });
      return box;
    },
  };
}
