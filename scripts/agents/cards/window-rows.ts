import { MAX_PERCENT, MIN_PERCENT, resetsAtSchema, type UsageWindow } from "../providers/provider-usage.ts";
import {
  DIM_SGR,
  measureVisibleLength,
  padVisibleText,
  paintText,
  SPACE,
  sanitizeCardText,
  truncateText,
} from "./card-text.ts";

const BAR_CELLS = 20;
const MIN_FILLED_BAR_CELLS = 1;
const FILLED_BAR_CELL = "\u2588";
const EMPTY_BAR_CELL = "\u2591";
const GREEN_ABOVE_PERCENT = 50;
const RED_AT_OR_BELOW_PERCENT = 20;

const COLUMN_GAP = "  ";
const PERCENT_FIELD_WIDTH = 4;
const BAR_ROW_FIXED_WIDTH = COLUMN_GAP.length * 2 + BAR_CELLS + PERCENT_FIELD_WIDTH;

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

type BarLevel = "green" | "yellow" | "red";

export const BAR_LEVEL_SGR: Readonly<Record<BarLevel, string>> = { green: "32", yellow: "33", red: "31" };

export interface CardRenderOptions {
  readonly colorEnabled: boolean;
  readonly innerWidth: number;
  readonly now: Date;
}

type ResetCountdown = { readonly state: "formatted"; readonly text: string } | { readonly state: "invalid-timestamp" };

function resolveBarLevel(percent: number): BarLevel {
  if (percent > GREEN_ABOVE_PERCENT) return "green";
  return percent > RED_AT_OR_BELOW_PERCENT ? "yellow" : "red";
}

function countFilledCells(percent: number): number {
  const cellsForPercent = Math.round((percent * BAR_CELLS) / MAX_PERCENT);
  return percent > MIN_PERCENT ? Math.max(MIN_FILLED_BAR_CELLS, cellsForPercent) : 0;
}

export function buildUsageBar(percent: number, colorEnabled: boolean): string {
  const filledCount = countFilledCells(percent);
  const filledCells = FILLED_BAR_CELL.repeat(filledCount);
  const emptyCells = EMPTY_BAR_CELL.repeat(BAR_CELLS - filledCount);
  const filled = paintText({ text: filledCells, sgr: BAR_LEVEL_SGR[resolveBarLevel(percent)], colorEnabled });
  const empty = paintText({ text: emptyCells, sgr: DIM_SGR, colorEnabled });
  return `${filled}${empty}`;
}

function describeRemaining(remainingMinutes: number): string {
  const days = Math.floor(remainingMinutes / MINUTES_PER_DAY);
  const hours = Math.floor((remainingMinutes % MINUTES_PER_DAY) / MINUTES_PER_HOUR);
  const minutes = remainingMinutes % MINUTES_PER_HOUR;
  const dayPart = remainingMinutes >= MINUTES_PER_DAY ? `${days}d ` : "";
  const hourPart = remainingMinutes >= MINUTES_PER_HOUR ? `${hours}h ` : "";
  return `${dayPart}${hourPart}${minutes}m`;
}

export function formatResetCountdown(resetsAt: string, now: Date): ResetCountdown {
  const parsedResetsAt = resetsAtSchema.safeParse(resetsAt);
  if (!parsedResetsAt.success) return { state: "invalid-timestamp" };
  const remainingMilliseconds = Date.parse(parsedResetsAt.data) - now.getTime();
  const remainingMinutes = Math.max(0, Math.floor(remainingMilliseconds / MS_PER_MINUTE));
  return { state: "formatted", text: `resets in ${describeRemaining(remainingMinutes)}` };
}

function buildWindowLines(usageWindow: UsageWindow, labelWidth: number, options: CardRenderOptions): string[] {
  const percent = Math.round(usageWindow.percentRemaining);
  const label = padVisibleText(truncateText(usageWindow.label, labelWidth), labelWidth);
  const bar = buildUsageBar(percent, options.colorEnabled);
  const percentText = `${percent}%`.padStart(PERCENT_FIELD_WIDTH);
  const barRow = `${label}${COLUMN_GAP}${bar}${COLUMN_GAP}${percentText}`;
  const countdown = formatResetCountdown(usageWindow.resetsAt, options.now);
  const resetText = countdown.state === "formatted" ? countdown.text : "reset time unknown";
  const singleRow = `${barRow}${COLUMN_GAP}${resetText}`;
  if (measureVisibleLength(singleRow) <= options.innerWidth) return [singleRow];
  const indentedResetText = `${SPACE.repeat(labelWidth + COLUMN_GAP.length)}${resetText}`;
  return [barRow, truncateText(indentedResetText, options.innerWidth)];
}

export function buildWindowRows(windows: readonly UsageWindow[], options: CardRenderOptions): readonly string[] {
  const sanitizedWindows = windows.map((usageWindow) => ({
    ...usageWindow,
    label: sanitizeCardText(usageWindow.label),
  }));
  const longestLabel = Math.max(0, ...sanitizedWindows.map((usageWindow) => measureVisibleLength(usageWindow.label)));
  const labelWidth = Math.min(longestLabel, options.innerWidth - BAR_ROW_FIXED_WIDTH);
  return sanitizedWindows.flatMap((usageWindow) => buildWindowLines(usageWindow, labelWidth, options));
}
