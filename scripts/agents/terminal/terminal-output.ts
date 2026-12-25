import { z } from "zod";
import { ANSI_ESCAPE, measureVisibleLength } from "../cards/card-text.ts";
import { MIN_CARD_WIDTH } from "../cards/usage-cards.ts";

export const HIDE_CURSOR_SEQUENCE = `${ANSI_ESCAPE}[?25l`;
export const SHOW_CURSOR_SEQUENCE = `${ANSI_ESCAPE}[?25h`;
export const SPINNER_LINE_RESET_SEQUENCE = `\r${ANSI_ESCAPE}[2K`;
export const SPINNER_TEXT = "Reading usage...";

const ERASE_BELOW_SEQUENCE = `${ANSI_ESCAPE}[0J`;
const SPINNER_FRAMES = "\u280b\u2819\u2839\u2838\u283c\u2834\u2826\u2827\u2807\u280f";
const SPINNER_INTERVAL_MILLISECONDS = 80;

const TERMINAL_MAX_WIDTH = 100;
const DEFAULT_CARD_WIDTH = 80;

const noColorVariableSchema = z.string().min(1);
const terminalColumnsSchema = z.number().int().positive();

export interface TerminalStream {
  readonly isTTY: boolean;
  readonly columns: number;
  write(text: string): void;
}

export interface TerminalSettings {
  readonly colorEnabled: boolean;
  readonly width: number;
}

function readCardWidth(stdout: TerminalStream): number {
  const parsedColumns = terminalColumnsSchema.safeParse(stdout.columns);
  if (!stdout.isTTY || !parsedColumns.success) return DEFAULT_CARD_WIDTH;
  return Math.min(Math.max(parsedColumns.data, MIN_CARD_WIDTH), TERMINAL_MAX_WIDTH);
}

export function readTerminalSettings(environment: typeof process.env, stdout: TerminalStream): TerminalSettings {
  const isNoColorRequested = noColorVariableSchema.safeParse(environment.NO_COLOR).success;
  return { colorEnabled: stdout.isTTY && !isNoColorRequested, width: readCardWidth(stdout) };
}

export function countPhysicalRows(frame: string, columns: number): number {
  const wrapWidth = terminalColumnsSchema.catch(DEFAULT_CARD_WIDTH).parse(columns);
  const terminatedLines = frame.split("\n").slice(0, -1);
  return terminatedLines.reduce(
    (rowCount, line) => rowCount + Math.max(1, Math.ceil(measureVisibleLength(line) / wrapWidth)),
    0,
  );
}

export function buildInPlaceReplacement(previousRowCount: number, text: string): string {
  const moveUpSequence = previousRowCount > 0 ? `${ANSI_ESCAPE}[${previousRowCount}A` : "";
  return `\r${moveUpSequence}${ERASE_BELOW_SEQUENCE}${text}`;
}

export async function showSpinnerWhileWaiting<T>(work: Promise<T>, output: TerminalStream): Promise<T> {
  if (!output.isTTY) return work;
  let frameIndex = 0;
  const drawFrame = (): void => {
    const frame = SPINNER_FRAMES.charAt(frameIndex % SPINNER_FRAMES.length);
    output.write(`${SPINNER_LINE_RESET_SEQUENCE}${frame} ${SPINNER_TEXT}`);
    frameIndex += 1;
  };
  drawFrame();
  const frameTimer = setInterval(drawFrame, SPINNER_INTERVAL_MILLISECONDS);
  try {
    return await work;
  } finally {
    clearInterval(frameTimer);
    output.write(SPINNER_LINE_RESET_SEQUENCE);
  }
}
