import {
  type Component,
  type TuiMouseEvent,
  type TuiMouseEventResult,
  truncateToWidth,
  visibleWidth,
} from "@earendil-works/pi-tui";
import { type SplitViewTheme, THEME_ACCENT, THEME_MUTED, THEME_WARNING } from "../../split-view/split-view-frame.ts";
import { harnessToolTarget, toolLabel } from "../../tool-rendering/result-presentation.ts";
import { isHarnessTool } from "../../tools/harness-tools.ts";
import { formatElapsed } from "../../values/format-measures.ts";
import { DOT_SEPARATOR, ELLIPSIS } from "../../values/text-lines.ts";
import { readMessageEntries, readMessageStartedAt } from "../parsing/assistant-content.ts";
import type { ToolActivity } from "../tool-activity.ts";
import { activitySummaryState, activityVisibility, type TranscriptScroll } from "./summary-state.ts";
import {
  DETAILS_LABEL,
  FOOTER_END_PREFIX,
  FOOTER_PREFIX,
  FOOTER_RESERVED_WIDTH,
  formatDivider,
  HEADER_PREFIX,
  LATEST_ACTIVITY_COLOR,
  readActionsForMessage,
  readActivityMark,
  readJumpToLatestHint,
  readLatestActivityText,
  readSpinnerFrame,
  SUMMARY_SEPARATOR,
  type SummaryHeaderParts,
  TWO_LINE_HEADER_PREFIX,
  wrapFooterParts,
} from "./summary-text.ts";

interface ActivitySummaryTarget {
  readonly messageNumber: number;
}

function singleLineTitleWidth(width: number, leading: string, trailing: string): number {
  return width - visibleWidth(`${HEADER_PREFIX}${leading} |  | ${trailing} `) - 1;
}

export class ActivitySummary implements Component {
  constructor(
    private readonly target: ActivitySummaryTarget,
    private readonly theme: Pick<SplitViewTheme, "fg">,
    private readonly scroll: TranscriptScroll,
  ) {}

  render(width: number): string[] {
    const working = activitySummaryState.isWorking();
    const frame = activitySummaryState.currentFrame();
    const expanded = activityVisibility.isVisible();
    const entries = readMessageEntries(this.target.messageNumber);
    const runningTools = entries.filter((entry) => isHarnessTool(entry.toolName) && entry.status === "running");
    const actionCount = readActionsForMessage(this.target.messageNumber).length;
    const leading = `Alt+V ${expanded ? "hide" : "show"}`;
    const countLabel = `${actionCount} ${actionCount === 1 ? "action" : "actions"}`;
    const duration = this.duration();
    const summaryParts = [countLabel, ...(duration ? [duration] : []), DETAILS_LABEL];
    const trailing = summaryParts.join(SUMMARY_SEPARATOR);
    const latestText = readLatestActivityText(this.target.messageNumber, entries, working);
    const activity = `${readActivityMark({ working, expanded, runningCount: runningTools.length, frame })} ${latestText}`;
    const toolLines = expanded && working ? this.runningToolLines(runningTools, frame, width) : [];
    const isAwayFromLatest = this.scroll.isAwayFromLatest();
    const twoLines =
      isAwayFromLatest ||
      toolLines.length > 0 ||
      singleLineTitleWidth(width, leading, trailing) < visibleWidth(activity);
    const header = this.header({ width, leading, trailing, activity, twoLines });
    const footerParts = isAwayFromLatest ? [...summaryParts, this.jumpToLatestHint()] : summaryParts;
    const footer = twoLines ? this.footer(footerParts, width) : [];
    return [header, ...toolLines, ...footer];
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    const isLeftClick = event.type === "click" && event.button === "left";
    const isHeaderRow = event.y === 0;
    if (!isLeftClick || !isHeaderRow) return undefined;
    activityVisibility.toggle();
    return { handled: true, render: true };
  }

  invalidate(): void {}

  private duration(): string {
    const startedAt = readMessageStartedAt(this.target.messageNumber);
    if (startedAt.state === "absent") return "";
    const completion = activitySummaryState.completion(this.target.messageNumber);
    const endedAt = completion.state === "present" ? completion.value : Date.now();
    return formatElapsed(endedAt - startedAt.value);
  }

  private header(parts: SummaryHeaderParts): string {
    const { width, leading, trailing, activity, twoLines } = parts;
    const titleWidth = Math.max(
      0,
      twoLines
        ? width - visibleWidth(`${TWO_LINE_HEADER_PREFIX}${leading}${SUMMARY_SEPARATOR}`) - 1
        : singleLineTitleWidth(width, leading, trailing),
    );
    const title =
      titleWidth > 0
        ? `${SUMMARY_SEPARATOR}${this.theme.fg(LATEST_ACTIVITY_COLOR, truncateToWidth(activity, titleWidth, ELLIPSIS, true))}`
        : "";
    const trailingText = twoLines ? "" : this.theme.fg(THEME_MUTED, `${SUMMARY_SEPARATOR}${trailing}`);
    const label = `${this.theme.fg(THEME_MUTED, leading)}${title}${trailingText}`;
    return formatDivider({
      theme: this.theme,
      label,
      width,
      prefix: twoLines ? TWO_LINE_HEADER_PREFIX : HEADER_PREFIX,
    });
  }

  private jumpToLatestHint(): string {
    return this.theme.fg(THEME_WARNING, readJumpToLatestHint());
  }

  private footer(parts: readonly string[], width: number): string[] {
    const lines = wrapFooterParts(parts, Math.max(1, width - FOOTER_RESERVED_WIDTH));
    return lines.map((text, index) =>
      formatDivider({
        theme: this.theme,
        label: this.theme.fg(THEME_MUTED, text),
        width,
        prefix: index === lines.length - 1 ? FOOTER_END_PREFIX : FOOTER_PREFIX,
      }),
    );
  }

  private runningToolLines(runningTools: readonly ToolActivity[], frame: number, width: number): string[] {
    const labelWidth = Math.max(1, width - FOOTER_RESERVED_WIDTH);
    return runningTools.map((tool) => {
      const target = isHarnessTool(tool.toolName) ? harnessToolTarget(tool.toolName, tool.args) : "";
      const targetSuffix = target ? `${DOT_SEPARATOR}${target}` : "";
      const label = `${readSpinnerFrame(frame)} ${toolLabel(tool.toolName)}${targetSuffix}`;
      const coloredLabel = this.theme.fg(THEME_ACCENT, truncateToWidth(label, labelWidth, ELLIPSIS, true));
      return formatDivider({ theme: this.theme, label: coloredLabel, width, prefix: FOOTER_PREFIX });
    });
  }
}
