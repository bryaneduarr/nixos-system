import { findLineNumber } from "../project/source-file.ts";

export interface LongParameterList {
  readonly line: number;
  readonly count: number;
  readonly names: string;
}

const MAXIMUM_PARAMETERS = 3;
const SCAN_WINDOW = 160;
const FUNCTION_BEFORE = /\bfunction\b\s*\*?\s*[\w$]*\s*(<[^()]*>)?\s*$/;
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

export function findLongParameterLists(code: string): readonly LongParameterList[] {
  return [...findParentheses(code)].flatMap(([open, close]) => {
    const isFunction = FUNCTION_BEFORE.test(code.slice(Math.max(0, open - SCAN_WINDOW), open));
    if (!isFunction && !ARROW_AFTER.test(code.slice(close + 1, close + 1 + SCAN_WINDOW))) return [];
    const parameters = code.slice(open + 1, close);
    const count = countParameters(parameters);
    const names = Array.from(parameters.matchAll(/(\w+)\??\s*:/g), ([, name]) => name).join(", ") || parameters;
    return count > MAXIMUM_PARAMETERS ? [{ line: findLineNumber(code, open), count, names }] : [];
  });
}
