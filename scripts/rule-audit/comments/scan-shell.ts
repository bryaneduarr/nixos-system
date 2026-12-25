import { createScanRecord, findEnd, findLineEnd, type ScannedSource, skipEscapedText } from "./scanned-source.ts";

const WORD_BREAK = /[\s;&|()<>]/;
const PARAMETER_WINDOW = 80;
const HEREDOC_START = /^<<(-?)\s*(?:'([^'\n]+)'|"([^"\n]+)"|\\?([\w.-]+))/;

const LITERAL_QUOTES_IN_PARAMETER = /^!?(\w+|[@*#?$!-])(\[[^\]]*\])?:?[-=+?]/;
const COMMAND_BREAK = /[;&|(\n)]/;
const COMMAND_CAN_FOLLOW = /^(then|do|else|elif|if|while|until|time|!|\{)$/;

interface Frame {
  readonly closing: ")" | "`" | "end";
  wordStart: number;
  isCommandWord: boolean;
  openParentheses: number;
  openCases: number;
  isClosed: boolean;
}

function skipArithmetic(text: string, start: number): number {
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    if (text[index] === ")") depth -= 1;
    if (depth === 0) return index + 1;
  }
  return text.length;
}

function trackCommandWord(frame: Frame, word: string): void {
  if (word === "case") frame.openCases += 1;
  if (word === "esac") frame.openCases -= 1;
  frame.isCommandWord = word === "" || COMMAND_CAN_FOLLOW.test(word);
}

export function scanShell(text: string): ScannedSource {
  const record = createScanRecord(text);
  const pendingHeredocs: RegExp[] = [];

  const readExpansion = (index: number, isInsideQuotes: boolean): number => {
    if (text.startsWith("$((", index)) return skipArithmetic(text, index + 1);
    if (text.startsWith("$(", index)) return readCommands(index + 2, ")");
    if (text.startsWith("${", index)) return readParameter(index + 2, isInsideQuotes);
    if (text.startsWith("$'", index)) return skipEscapedText(text, index + 1, "'");
    return text[index + 1] === "#" ? index + 2 : index + 1;
  };

  const readQuotable = (index: number, isInsideQuotes: boolean): number => {
    switch (text[index]) {
      case "\\":
        return index + 2;
      case "`":
        return readCommands(index + 1, "`");
      case "$":
        return isInsideQuotes && text[index + 1] === "'" ? index + 1 : readExpansion(index, isInsideQuotes);
      case '"':
        return readUntil(index + 1, '"', true);
      case "'":
        return isInsideQuotes ? index + 1 : findEnd(text, "'", index + 1);
      case undefined:
        return text.length;
    }
    return index + 1;
  };

  function readUntil(start: number, closing: string, isInsideQuotes: boolean): number {
    let index = start;
    while (index < text.length && text[index] !== closing) index = readQuotable(index, isInsideQuotes);
    return index + 1;
  }

  function readParameter(start: number, isInsideQuotes: boolean): number {
    const keepsQuotes = isInsideQuotes && LITERAL_QUOTES_IN_PARAMETER.test(text.slice(start, start + PARAMETER_WINDOW));
    return readUntil(start, "}", keepsQuotes);
  }

  const readHeredocBody = (start: number, delimiter: RegExp): number => {
    let index = start;
    while (index < text.length) {
      const lineEnd = findLineEnd(text, index);
      const line = text.slice(index, lineEnd);
      index = lineEnd + 1;
      if (delimiter.test(line)) break;
    }
    return Math.min(index, text.length);
  };

  const readRedirect = (index: number): number => {
    if (text.startsWith("<<<", index)) return index + 3;
    const heredoc = HEREDOC_START.exec(text.slice(index, index + 80));
    if (heredoc === null) return index + 1;
    const [matched, , ...names] = heredoc;
    const delimiter = names.find((name) => name !== undefined);
    if (delimiter !== undefined) {
      pendingHeredocs.push(new RegExp(`^\\s*${delimiter.replace(/[^\w]/g, "\\$&")}\\s*$`));
    }
    return index + matched.length;
  };

  const closesFrame = (frame: Frame, character: string): boolean => {
    if (character === "(") frame.openParentheses += 1;
    if (character !== ")") return false;
    if (frame.openParentheses === 0) return frame.closing === ")" && frame.openCases <= 0;
    frame.openParentheses -= 1;
    return false;
  };

  const readWordBreak = (frame: Frame, index: number): number => {
    const character = text.charAt(index);
    const word = text.slice(frame.wordStart, index);
    if (word === "" && text.startsWith("((", index)) return skipArithmetic(text, index);
    if (frame.isCommandWord) trackCommandWord(frame, word);
    if (COMMAND_BREAK.test(character)) frame.isCommandWord = true;
    frame.isClosed = closesFrame(frame, character);
    const next = character === "<" ? readRedirect(index) : index + 1;
    return character === "\n" ? pendingHeredocs.splice(0).reduce(readHeredocBody, next) : next;
  };

  const readCommandCharacter = (frame: Frame, index: number): number => {
    const character = text.charAt(index);
    if (character === "`" && frame.closing === "`") {
      frame.isClosed = true;
      return index + 1;
    }
    if (WORD_BREAK.test(character)) {
      const next = readWordBreak(frame, index);
      frame.wordStart = next;
      return next;
    }
    if (character !== "#" || index !== frame.wordStart) return readQuotable(index, false);
    const end = findLineEnd(text, index);
    record.addComment(index, end);
    frame.wordStart = end;
    return end;
  };

  function readCommands(start: number, closing: Frame["closing"]): number {
    const frame: Frame = {
      closing,
      wordStart: start,
      isCommandWord: true,
      openParentheses: 0,
      openCases: 0,
      isClosed: false,
    };
    let index = start;
    while (index < text.length && !frame.isClosed) index = readCommandCharacter(frame, index);
    return index;
  }

  readCommands(0, "end");
  return record.finish();
}
