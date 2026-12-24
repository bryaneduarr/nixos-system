import type { Theme } from "@earendil-works/pi-coding-agent";
import { wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { activityStore } from "../../activity/activity-store.ts";
import {
  MESSAGE_ACTIVITY_NAME,
  REPLY_ACTIVITY_NAME,
  type THINKING_ACTIVITY_NAME,
  TOKENS_ACTIVITY_NAME,
  type ToolActivity,
  UPDATE_ACTIVITY_NAME,
} from "../../activity/tool-activity.ts";
import { THEME_ACCENT } from "../../split-view/split-view-frame.ts";
import { TASK_TOOL_NAME } from "../../subagents/roles/task-roles.ts";
import { isHarnessTool } from "../../tools/harness-tools.ts";
import { formatTime, plural } from "../../values/format-measures.ts";
import { DOT_SEPARATOR } from "../../values/text-lines.ts";
import { isPseudoEntryTool, readEndedAt } from "../activity-labels.ts";
import type { InspectorRow, InspectorRowLookup } from "../lists/inspector-rows.ts";
import { formatInput, formatOutput, NO_TEXT_LABEL } from "./detail-content.ts";
import {
  artifactNoticeLines,
  BLANK_DETAIL_LINE,
  boxedDetailLines,
  type DetailArtifact,
  type DetailLine,
  detailColor,
  detailHeading,
  detailTargetLines,
  detailTimingLabel,
} from "./detail-lines.ts";
import { taskSummaryLines, turnUsageDetail } from "./task-summary.ts";

interface DetailOptions {
  readonly row: InspectorRow;
  readonly width: number;
  readonly artifact: DetailArtifact;
}

export type PseudoEntryTool =
  | typeof MESSAGE_ACTIVITY_NAME
  | typeof UPDATE_ACTIVITY_NAME
  | typeof REPLY_ACTIVITY_NAME
  | typeof THINKING_ACTIVITY_NAME
  | typeof TOKENS_ACTIVITY_NAME;

interface PseudoEntryLinesOptions {
  readonly tool: PseudoEntryTool;
  readonly entry: ToolActivity;
  readonly startedAt: number;
  readonly timing: string;
  readonly rawText: string;
  readonly width: number;
}

interface WrappedDetailOptions {
  readonly lookup: InspectorRowLookup;
  readonly width: number;
  readonly theme: Theme;
  readonly artifact: DetailArtifact;
}

function userMessageLines({ entry, startedAt, rawText, width }: PseudoEntryLinesOptions): DetailLine[] {
  const entries = activityStore.all();
  const index = entries.indexOf(entry);
  const following = entries.slice(index + 1);
  const nextMessageIndex = following.findIndex((followingEntry) => followingEntry.toolName === MESSAGE_ACTIVITY_NAME);
  const group = nextMessageIndex < 0 ? following : following.slice(0, nextMessageIndex);
  const calls = group.filter((groupEntry) => isHarnessTool(groupEntry.toolName)).length;
  const callLabel = plural(calls, "tool call");

  return [
    {
      text: `${callLabel} after this message${DOT_SEPARATOR}${formatTime(startedAt)}`,
      color: THEME_ACCENT,
      bold: false,
    },
    BLANK_DETAIL_LINE,
    ...boxedDetailLines({ title: "user message", text: rawText || NO_TEXT_LABEL, color: THEME_ACCENT, width }),
  ];
}

function pseudoEntryLines(options: PseudoEntryLinesOptions): DetailLine[] {
  const { tool, entry, timing, rawText, width } = options;
  if (tool === MESSAGE_ACTIVITY_NAME) return userMessageLines(options);
  if (tool === UPDATE_ACTIVITY_NAME) {
    return [
      { text: `AGENT UPDATE  ${timing}`, color: THEME_ACCENT, bold: true },
      BLANK_DETAIL_LINE,
      ...boxedDetailLines({ title: "update", text: rawText, color: THEME_ACCENT, width }),
    ];
  }
  if (tool === REPLY_ACTIVITY_NAME) {
    return [
      { text: `REPLY  ${timing}`, color: THEME_ACCENT, bold: true },
      BLANK_DETAIL_LINE,
      ...boxedDetailLines({ title: "reply", text: rawText, color: THEME_ACCENT, width }),
    ];
  }
  if (tool === TOKENS_ACTIVITY_NAME) {
    return [
      { text: `TOKENS  ${timing}`, color: THEME_ACCENT, bold: true },
      BLANK_DETAIL_LINE,
      ...boxedDetailLines({ title: "usage", text: turnUsageDetail(entry.usage), color: THEME_ACCENT, width }),
    ];
  }
  return [
    { text: `THINKING  ${timing}`, color: THEME_ACCENT, bold: true },
    BLANK_DETAIL_LINE,
    ...boxedDetailLines({ title: "thinking", text: rawText || "(redacted)", color: THEME_ACCENT, width }),
  ];
}

export function buildDetail({ row, width, artifact }: DetailOptions): DetailLine[] {
  const entry = row.entry;
  const isChildCall = row.level === "sub";
  const call = row.level === "sub" ? row.sub : entry;
  const tool = call.toolName;
  const args = call.args;
  const startedAt = call.startedAt;
  const rawText = artifact.kind === "loaded" ? artifact.text : call.text;
  const color = detailColor(tool);
  const timing = detailTimingLabel(startedAt, readEndedAt(row));
  const lines: DetailLine[] = [
    detailHeading({ tool, args, status: call.status, startedAt }),
    ...detailTargetLines({ tool, args, isChildCall, color }),
    BLANK_DETAIL_LINE,
  ];

  if (isPseudoEntryTool(tool)) {
    return [...lines, ...pseudoEntryLines({ tool, entry, startedAt, timing, rawText, width })];
  }

  if (!isChildCall && tool === TASK_TOOL_NAME) lines.push(...taskSummaryLines(entry));

  lines.push({ text: `INPUT  ${timing}`, color, bold: true });
  lines.push(BLANK_DETAIL_LINE);
  lines.push(...boxedDetailLines({ title: "input", text: formatInput(tool, args), color, width }));
  lines.push(BLANK_DETAIL_LINE);
  lines.push(...artifactNoticeLines(entry, artifact));

  const outputTitle = artifact.kind === "loaded" ? "ARTIFACT" : "OUTPUT";
  const outputBoxTitle = artifact.kind === "loaded" ? "json" : "result";
  lines.push({ text: outputTitle, color, bold: true });
  lines.push(BLANK_DETAIL_LINE);
  lines.push(...boxedDetailLines({ title: outputBoxTitle, text: formatOutput(rawText), color, width }));
  return lines;
}

export function wrappedDetail({ lookup, width, theme, artifact }: WrappedDetailOptions): string[] {
  if (!lookup.found) return [];

  const lines: string[] = [];
  const details = buildDetail({ row: lookup.row, width, artifact });

  for (const detail of details) {
    if (detail.text === "") {
      lines.push("");
      continue;
    }

    const coloredText = detail.color === "plain" ? detail.text : theme.fg(detail.color, detail.text);
    const styledText = detail.bold ? theme.bold(coloredText) : coloredText;

    const wrappedLines = wrapTextWithAnsi(styledText, width);
    lines.push(...(wrappedLines.length > 0 ? wrappedLines : [""]));
  }

  return lines;
}
