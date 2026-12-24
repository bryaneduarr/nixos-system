import { createScanRecord, findEnd, findLineEnd, type ScannedSource, skipEscapedText } from "./scanned-source.ts";

const LONG_BRACKET = /^\[(=*)\[/;

function readLongBracket(text: string, start: number): number {
  const opening = LONG_BRACKET.exec(text.slice(start, start + 20));
  if (opening === null) return start;
  const [matched, level] = opening;
  return findEnd(text, `]${level}]`, start + matched.length);
}

export function scanLua(text: string): ScannedSource {
  const record = createScanRecord(text);
  let index = 0;
  while (index < text.length) {
    const character = text.charAt(index);
    if (text.startsWith("--", index)) {
      const blockEnd = readLongBracket(text, index + 2);
      const end = blockEnd === index + 2 ? findLineEnd(text, index) : blockEnd;
      record.addComment(index, end);
      index = end;
    } else if (character === '"' || character === "'") {
      const end = skipEscapedText(text, index, character);
      record.blankText(index + 1, end - 1);
      index = end;
    } else {
      const end = readLongBracket(text, index);
      if (end > index) record.blankText(index, end);
      index = Math.max(end, index + 1);
    }
  }
  return record.finish();
}
