import { findLineNumber } from "../project/source-file.ts";

export interface LongParameterList {
  readonly line: number;
  readonly count: number;
  readonly names: string;
}

const MAXIMUM_PARAMETERS = 3;
const SCAN_WINDOW = 160;
const FUNCTION_BEFORE = /\bfunction\b\s*\*?\s*[\w$]*\s*(<[^()]*>)?\s*$/;
const CALL_BEFORE = /[\w$)\]]\s*(<[^()]*>)?\s*$/;
const KEYWORD_BEFORE = /\b(async|return|default|yield|case|new|extends)\s*(<[^()]*>)?\s*$/;
const MEMBER_BEFORE =
  /(^|[\n{};,])\s*((public|private|protected|static|abstract|override|async|get|set)\s+)*\*?[\w$#]+\??\s*(<[^()]*>)?\s*$/;
const BODY_OR_TYPE_AFTER = /^\s*[{:]/;
const TYPED_PARAMETER = /^\s*((public|private|protected|readonly)\s+)*([\w$]+\??|\{[^}]*\})\s*:/;
const ARROW_AFTER = /^\s*(:[^=;{}]*?)?=>/;

function findParentheses(code: string): ReadonlyMap<number, number> {
  const closeByOpen = new Map<number, number>();
  const openIndexes: number[] = [];
  for (let index = 0; index < code.length; index += 1) {
    if (code[index] === "(") openIndexes.push(index);
    const openIndex = code[index] === ")" ? openIndexes.pop() : undefined;
    if (openIndex !== undefined) closeByOpen.set(openIndex, index);
  }
  return closeByOpen;
}

function countParameters(parameterText: string): number {
  let depth = 0;
  let count = 0;
  let segmentHasText = false;
  for (const character of parameterText.replaceAll("=>", "  ")) {
    if ("([{<".includes(character)) depth += 1;
    if (")]}>".includes(character)) depth -= 1;
    const endsParameter = character === "," && depth === 0;
    if (endsParameter && segmentHasText) count += 1;
    segmentHasText = !endsParameter && (segmentHasText || character.trim() !== "");
  }
  return segmentHasText ? count + 1 : count;
}

function takesParameters(before: string, parameters: string, after: string): boolean {
  if (FUNCTION_BEFORE.test(before)) return true;
  if (MEMBER_BEFORE.test(before) && !KEYWORD_BEFORE.test(before)) {
    return TYPED_PARAMETER.test(parameters) && BODY_OR_TYPE_AFTER.test(after);
  }
  const isCall = CALL_BEFORE.test(before) && !KEYWORD_BEFORE.test(before);
  return !isCall && ARROW_AFTER.test(after);
}

export function findLongParameterLists(code: string): readonly LongParameterList[] {
  return [...findParentheses(code)].flatMap(([open, close]) => {
    const before = code.slice(Math.max(0, open - SCAN_WINDOW), open);
    const parameters = code.slice(open + 1, close);
    if (!takesParameters(before, parameters, code.slice(close + 1, close + 1 + SCAN_WINDOW))) return [];
    const count = countParameters(parameters);
    const names = Array.from(parameters.matchAll(/(\w+)\??\s*:/g), ([, name]) => name).join(", ") || parameters;
    return count > MAXIMUM_PARAMETERS ? [{ line: findLineNumber(code, open), count, names }] : [];
  });
}
