import { basename, resolve } from "node:path";
import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { THEME_ACCENT, THEME_MUTED, THEME_TEXT } from "../split-view/split-view-frame.ts";
import {
  EDIT_TOOL_NAME,
  type HarnessTool,
  isHarnessTool,
  READ_TOOL_NAME,
  RUN_TOOL_NAME,
  SEARCH_TOOL_NAME,
} from "../tools/harness-tools.ts";
import { splitLeadingCd } from "../tools/run/run-request.ts";
import { SEARCH_FAILURE_PREFIX } from "../tools/search/search-result.ts";
import { firstLine, oneLine } from "../values/text-lines.ts";
import {
  DONE_DETAIL_LABEL,
  ERROR_DETAIL_FALLBACK,
  errorDetail,
  FAILED_LABEL,
  OK_DETAIL_FALLBACK,
  PRESENTATION_RUNNING_LABEL,
  successDetail,
} from "./result-details.ts";

export const TOOL_COLORS: Record<HarnessTool, ThemeColor> = {
  [SEARCH_TOOL_NAME]: THEME_ACCENT,
  [READ_TOOL_NAME]: "success",
  [EDIT_TOOL_NAME]: "warning",
  [RUN_TOOL_NAME]: "toolTitle",
};

const TOOL_TITLES: Record<HarnessTool, string> = {
  [SEARCH_TOOL_NAME]: "SEARCH",
  [READ_TOOL_NAME]: "READ",
  [EDIT_TOOL_NAME]: "EDIT",
  [RUN_TOOL_NAME]: "RUN",
};

export type HarnessVisualState = "running" | "success" | "error";

export interface HarnessPresentation {
  readonly title: string;
  readonly target: string;
  readonly state: HarnessVisualState;
  readonly details: readonly string[];
}

interface ResultPresentationInput {
  readonly tool: HarnessTool;
  readonly args: Record<string, unknown>;
  readonly text: string;
  readonly state: HarnessVisualState;
}

interface ResultVisualStateInput {
  readonly tool: HarnessTool;
  readonly text: string;
  readonly isPartial: boolean;
  readonly isError: boolean;
}

export function boxTitle(tool: HarnessTool, theme: Theme): string {
  return theme.fg("toolTitle", theme.bold(TOOL_TITLES[tool]));
}

function stringArg(args: Record<string, unknown>, key: string): string {
  const argument = args[key];
  return typeof argument === "string" ? argument : "";
}

function runTarget(command: string, cwd: string): string {
  const leadingCd = cwd ? { kind: "none" as const } : splitLeadingCd(command);
  const shownCommand = leadingCd.kind === "split" ? leadingCd.command : command;
  const directory = leadingCd.kind === "split" ? leadingCd.directory : cwd;
  const isSessionDirectory = !directory || resolve(directory) === process.cwd();
  const directoryLabel = isSessionDirectory ? "" : ` (in ${basename(directory)})`;
  return `${oneLine(shownCommand)}${directoryLabel}`;
}

export function harnessToolTarget(tool: HarnessTool, args: Record<string, unknown>): string {
  switch (tool) {
    case SEARCH_TOOL_NAME: {
      const query = oneLine(stringArg(args, "query"));
      const kind = stringArg(args, "kind");
      return kind && kind !== "auto" ? `${query} (${kind})` : query;
    }
    case READ_TOOL_NAME:
      return oneLine(stringArg(args, "path"));
    case EDIT_TOOL_NAME: {
      const from = stringArg(args, "from") || stringArg(args, "path");
      const to = stringArg(args, "to");
      return to ? `${from} -> ${to}` : oneLine(from);
    }
    case RUN_TOOL_NAME:
      return runTarget(stringArg(args, "command"), stringArg(args, "cwd"));
    default:
      return tool satisfies never;
  }
}

export function toolLabel(name: string): string {
  return isHarnessTool(name) ? TOOL_TITLES[name] : name.toUpperCase();
}

export function presentationLines(presentation: HarnessPresentation, theme: Theme): string[] {
  const lines = [theme.fg(THEME_TEXT, presentation.target)];
  if (presentation.state === "running") {
    lines.push(theme.fg("warning", PRESENTATION_RUNNING_LABEL));
    for (const detail of presentation.details) lines.push(theme.fg(THEME_MUTED, detail));
    return lines;
  }
  const [first, ...rest] = presentation.details;
  if (presentation.state === "error") {
    lines.push(theme.fg("error", `${FAILED_LABEL} - ${first ?? ERROR_DETAIL_FALLBACK}`));
    for (const detail of rest) lines.push(theme.fg("error", detail));
    return lines;
  }
  lines.push(theme.fg("success", `${DONE_DETAIL_LABEL} - ${first ?? OK_DETAIL_FALLBACK}`));
  for (const detail of rest) lines.push(theme.fg(THEME_MUTED, detail));
  return lines;
}

export function resultFailed(tool: HarnessTool, text: string): boolean {
  switch (tool) {
    case READ_TOOL_NAME:
      return text.startsWith("Unable to read") || /not found in /.test(firstLine(text));
    case EDIT_TOOL_NAME:
      return /^(?:Create|Delete|Move|Replace) failed:/.test(text);
    case RUN_TOOL_NAME:
      return /^exit:(?!\s*0\b)/.test(text);
    case SEARCH_TOOL_NAME:
      return (
        text.startsWith("No query provided.") ||
        text.startsWith("Limit must be greater than zero.") ||
        text.startsWith("Path not found:") ||
        text.startsWith(SEARCH_FAILURE_PREFIX)
      );
    default:
      return tool satisfies never;
  }
}

export function resultPresentation({ tool, args, text, state }: ResultPresentationInput): HarnessPresentation {
  const base = { title: TOOL_TITLES[tool], target: harnessToolTarget(tool, args) };
  if (state === "running") return { ...base, state, details: [] };
  if (state === "error") return { ...base, state, details: errorDetail(tool, text) };
  return { ...base, state, details: successDetail(tool, text) };
}

export function resultVisualState({ tool, text, isPartial, isError }: ResultVisualStateInput): HarnessVisualState {
  if (isPartial) return "running";
  return isError || resultFailed(tool, text) ? "error" : "success";
}

export function runningPresentation(tool: HarnessTool, args: Record<string, unknown>): HarnessPresentation {
  return { title: TOOL_TITLES[tool], target: harnessToolTarget(tool, args), state: "running", details: [] };
}
