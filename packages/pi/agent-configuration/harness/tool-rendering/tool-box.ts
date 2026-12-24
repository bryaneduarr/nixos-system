import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import {
  type Component,
  type TuiMouseEvent,
  type TuiMouseEventResult,
  truncateToWidth,
  visibleWidth,
} from "@earendil-works/pi-tui";
import { activityVisibility } from "../activity/summary/summary-state.ts";
import { readToolActivity, type ToolActivityLookup } from "../activity/tool-activity.ts";
import { inspectRequestStore } from "../inspector/inspect-request.ts";
import { THEME_MUTED } from "../split-view/split-view-frame.ts";
import type { ValueState } from "../values/value-state.ts";
import { ELAPSED_TIME_LABEL } from "./result-details.ts";

const BOX_TITLE_PREFIX = "+-- ";
const BOX_CORNER = "+";
const BOX_HORIZONTAL_RULE = "-";
const BOX_VERTICAL_RULE = "|";
const MIN_BOX_WIDTH = 24;
export const MAX_BOX_WIDTH = 76;
const MIN_RENDERABLE_BOX_WIDTH = 8;
const BOX_CORNER_WIDTH = 1;
export const BOX_SIDE_CHROME_WIDTH = 4;

type ToolBoxCache =
  | { readonly state: "stale" }
  | { readonly state: "rendered"; readonly width: number; readonly lines: readonly string[] };

interface ToolBoxContent {
  readonly title: string;
  readonly lines: readonly string[];
  readonly toolCall: ValueState<string>;
  readonly color: ThemeColor;
  readonly elapsedStartedAt: ValueState<number>;
}

class EmptyComponent implements Component {
  render(): string[] {
    return [];
  }

  invalidate(): void {}
}

export function renderBox(title: string, lines: readonly string[], width: number): string[] {
  if (width < MIN_RENDERABLE_BOX_WIDTH) {
    return [`${BOX_TITLE_PREFIX}${title}`];
  }

  const prefix = `${BOX_TITLE_PREFIX}${title} `;
  const titleDashes = Math.max(0, width - visibleWidth(prefix) - BOX_CORNER_WIDTH);
  const bottomDashes = Math.max(0, width - 2 * BOX_CORNER_WIDTH);
  const inner = Math.max(0, width - BOX_SIDE_CHROME_WIDTH);

  const rendered = [`${prefix}${BOX_HORIZONTAL_RULE.repeat(titleDashes)}${BOX_CORNER}`];
  for (const line of lines) {
    rendered.push(`${BOX_VERTICAL_RULE} ${truncateToWidth(line, inner, "", true)} ${BOX_VERTICAL_RULE}`);
  }
  rendered.push(`${BOX_CORNER}${BOX_HORIZONTAL_RULE.repeat(bottomDashes)}${BOX_CORNER}`);
  return rendered;
}

function boxWidth(available: number, title: string, lines: readonly string[]): number {
  const titleWidth = visibleWidth(`${BOX_TITLE_PREFIX}${title} `) + BOX_CORNER_WIDTH;
  const bodyWidth = lines.reduce((max, line) => Math.max(max, visibleWidth(line)), 0) + BOX_SIDE_CHROME_WIDTH;
  const desired = Math.max(MIN_BOX_WIDTH, titleWidth, bodyWidth);
  const maxAllowed = Math.max(MIN_RENDERABLE_BOX_WIDTH, Math.min(available, MAX_BOX_WIDTH));
  return Math.min(desired, maxAllowed);
}

export function boxLines(available: number, title: string, lines: readonly string[]): string[] {
  return renderBox(title, lines, boxWidth(available, title, lines));
}

export class ToolBox implements Component {
  private content: ToolBoxContent;
  private cache: ToolBoxCache = { state: "stale" };

  constructor(
    private readonly theme: Pick<Theme, "fg">,
    title: string,
    lines: readonly string[],
    color: ThemeColor,
    private readonly showElapsed: boolean,
  ) {
    this.content = {
      title,
      lines,
      toolCall: { state: "absent" },
      color,
      elapsedStartedAt: { state: "absent" },
    };
  }

  setContent(content: ToolBoxContent): void {
    this.content = content;
    this.invalidate();
  }

  invalidate(): void {
    this.cache = { state: "stale" };
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    const toolCall = this.content.toolCall;
    const isLeftClick = event.type === "click" && event.button === "left";
    if (toolCall.state === "absent" || toolCall.value === "" || !isLeftClick) return undefined;
    inspectRequestStore.requestInspection(toolCall.value);
    return { handled: true, focus: true };
  }

  render(width: number): string[] {
    if (!activityVisibility.isVisible()) return [];

    const lookup = readToolActivity(this.content.toolCall);
    const isRunning = lookup.found && lookup.entry.status === "running";
    if (this.cache.state === "rendered" && this.cache.width === width && !isRunning) return [...this.cache.lines];

    const rendered = boxLines(width, this.content.title, this.linesWithElapsed(lookup, isRunning)).map((line) =>
      this.theme.fg(this.content.color, line),
    );
    this.cache = { state: "rendered", width, lines: rendered };
    return rendered;
  }

  private linesWithElapsed(lookup: ToolActivityLookup, isRunning: boolean): readonly string[] {
    const timerStart = this.timerStart(lookup, isRunning);
    if (timerStart.state === "absent") return this.content.lines;

    const displayLines = this.content.lines.filter((line) => !line.includes(ELAPSED_TIME_LABEL));
    const elapsedSeconds = ((Date.now() - timerStart.value) / 1000).toFixed(1);
    const timeLine = this.theme.fg(THEME_MUTED, `${ELAPSED_TIME_LABEL}${elapsedSeconds} s`);
    return [...displayLines, timeLine];
  }

  private timerStart(lookup: ToolActivityLookup, isRunning: boolean): ValueState<number> {
    if (this.content.elapsedStartedAt.state === "present") return this.content.elapsedStartedAt;
    const isTimedRun = isRunning && this.showElapsed && lookup.found;
    return isTimedRun ? { state: "present", value: lookup.entry.startedAt } : { state: "absent" };
  }
}

export function reuseOrCreateToolBox(lastComponent: ValueState<Component>, theme: Theme, color: ThemeColor): ToolBox {
  if (lastComponent.state === "present" && lastComponent.value instanceof ToolBox) return lastComponent.value;
  return new ToolBox(theme, "", [], color, true);
}

export const EMPTY = new EmptyComponent();
