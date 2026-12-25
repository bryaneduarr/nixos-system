import { createScanRecord, findLineEnd, type ScannedSource } from "./scanned-source.ts";

export function scanJq(text: string): ScannedSource {
  const record = createScanRecord(text);

  const readString = (start: number): number => {
    let index = start + 1;
    while (index < text.length && text[index] !== '"') {
      const isInterpolation = text.startsWith("\\(", index);
      const end = isInterpolation ? readCode(index + 2) + 1 : index + (text[index] === "\\" ? 2 : 1);
      if (!isInterpolation) record.blankText(index, end);
      index = end;
    }
    return index + 1;
  };

  const readToken = (index: number): number => {
    if (text[index] === '"') return readString(index);
    if (text[index] !== "#") return index + 1;
    const end = findLineEnd(text, index);
    record.addComment(index, end);
    return end;
  };

  function readCode(start: number): number {
    let index = start;
    let openParentheses = 0;
    while (index < text.length) {
      if (text[index] === "(") openParentheses += 1;
      if (text[index] === ")") openParentheses -= 1;
      if (openParentheses < 0 && start > 0) return index;
      index = readToken(index);
    }
    return index;
  }

  readCode(0);
  return record.finish();
}
