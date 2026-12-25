import { createScanRecord, findEnd, findLineEnd, type ScannedSource, skipEscapedText } from "./scanned-source.ts";

const REGEX_CAN_FOLLOW =
  /(^|[=([{,;:!&|?*%~^<>}]|(?<!\+)\+|(?<!-)-|\b(return|typeof|case|in|of|do|else|void|throw|yield|await))\s*$/;
const CONDITION_CAN_FOLLOW = /(?<![.\w$])(if|while|for|with|for\s+await)\s*$/;
const LOOK_BEHIND = 40;

function skipRegex(text: string, start: number): number {
  let inCharacterClass = false;
  for (let index = start + 1; index < text.length; index += 1) {
    const character = text[index];
    if (character === "\n") return index;
    if (character === "\\") index += 1;
    else if (character === "[") inCharacterClass = true;
    else if (character === "]") inCharacterClass = false;
    else if (character === "/" && !inCharacterClass) return index + 1;
  }
  return text.length;
}

export function scanScript(text: string): ScannedSource {
  const record = createScanRecord(text);
  let codeBefore = "";
  const conditionParentheses: boolean[] = [];

  const readTemplate = (start: number): number => {
    let index = start + 1;
    while (index < text.length && text[index] !== "`") {
      const isInterpolation = text.startsWith("${", index);
      const end = isInterpolation ? readCode(index + 2) + 1 : index + (text[index] === "\\" ? 2 : 1);
      if (!isInterpolation) record.blankText(index, end);
      index = end;
    }
    codeBefore = "`";
    return index + 1;
  };

  const readComment = (index: number): number => {
    const end = text[index + 1] === "/" ? findLineEnd(text, index) : findEnd(text, "*/", index + 2);
    record.addComment(index, end);
    return end;
  };

  const readDelimited = (index: number, end: number): number => {
    record.blankText(index + 1, end - 1);
    codeBefore = '"';
    return end;
  };

  const rememberCode = (character: string): void => {
    if (character === "(") conditionParentheses.push(CONDITION_CAN_FOLLOW.test(codeBefore));
    const endsCondition = character === ")" && conditionParentheses.pop() === true;
    codeBefore = endsCondition ? ";" : (codeBefore + character).slice(-LOOK_BEHIND);
  };

  const readCharacter = (index: number): number => {
    const character = text.charAt(index);
    if (text.startsWith("//", index) || text.startsWith("/*", index)) return readComment(index);
    if (character === "`") return readTemplate(index);
    if (character === '"' || character === "'") return readDelimited(index, skipEscapedText(text, index, character));
    if (character === "/" && REGEX_CAN_FOLLOW.test(codeBefore)) return readDelimited(index, skipRegex(text, index));
    rememberCode(character);
    return index + 1;
  };

  function readCode(start: number): number {
    let index = start;
    let openBraces = 0;
    while (index < text.length) {
      if (text[index] === "{") openBraces += 1;
      if (text[index] === "}") openBraces -= 1;
      if (openBraces < 0 && start > 0) return index;
      index = readCharacter(index);
    }
    return index;
  }

  readCode(0);
  return record.finish();
}
