export const ANSI_ESCAPE = "\u001b";
export const ANSI_RESET_SEQUENCE = `${ANSI_ESCAPE}[0m`;
export const ANSI_SGR_PATTERN = new RegExp(`${ANSI_ESCAPE}\\[[0-9;]*m`, "g");
export const DIM_SGR = "2";
export const SPACE = " ";

const ELLIPSIS = "\u2026";
const WHITESPACE_RUN_PATTERN = /\s+/g;
const MAX_C0_CONTROL_CODE = 0x1f;
const DELETE_CONTROL_CODE = 0x7f;
const MAX_C1_CONTROL_CODE = 0x9f;

interface PaintTextInput {
  readonly text: string;
  readonly sgr: string;
  readonly colorEnabled: boolean;
}

export function paintText({ text, sgr, colorEnabled }: PaintTextInput): string {
  const isPaintable = colorEnabled && text !== "";
  return isPaintable ? `${ANSI_ESCAPE}[${sgr}m${text}${ANSI_RESET_SEQUENCE}` : text;
}

export function measureVisibleLength(text: string): number {
  return Array.from(text.replace(ANSI_SGR_PATTERN, "")).length;
}

export function padVisibleText(text: string, width: number): string {
  return `${text}${SPACE.repeat(width - measureVisibleLength(text))}`;
}

export function truncateText(text: string, maxWidth: number): string {
  const characters = Array.from(text);
  if (characters.length <= maxWidth) return text;
  if (maxWidth <= 0) return "";
  return `${characters.slice(0, maxWidth - ELLIPSIS.length).join("")}${ELLIPSIS}`;
}

function isControlCharacter(character: string): boolean {
  const charCode = character.charCodeAt(0);
  const isC0Control = charCode <= MAX_C0_CONTROL_CODE;
  const isDeleteOrC1Control = charCode >= DELETE_CONTROL_CODE && charCode <= MAX_C1_CONTROL_CODE;
  return isC0Control || isDeleteOrC1Control;
}

export function sanitizeCardText(text: string): string {
  return Array.from(text, (character) => (isControlCharacter(character) ? SPACE : character))
    .join("")
    .replace(WHITESPACE_RUN_PATTERN, SPACE)
    .trim();
}

function splitWordToWidth(word: string, lineWidth: number): string[] {
  const characters = Array.from(word);
  const pieces: string[] = [];
  for (let start = 0; start < characters.length; start += lineWidth) {
    pieces.push(characters.slice(start, start + lineWidth).join(""));
  }
  return pieces;
}

export function wrapPlainText(text: string, width: number): readonly string[] {
  const lineWidth = Math.max(1, width);
  const words = text
    .split(WHITESPACE_RUN_PATTERN)
    .filter((word) => word !== "")
    .flatMap((word) => splitWordToWidth(word, lineWidth));
  const lines: string[] = [];
  let currentLine = "";
  for (const word of words) {
    const extendedLine = currentLine === "" ? word : `${currentLine}${SPACE}${word}`;
    if (measureVisibleLength(extendedLine) <= lineWidth) {
      currentLine = extendedLine;
    } else {
      lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine !== "") lines.push(currentLine);
  return lines;
}
