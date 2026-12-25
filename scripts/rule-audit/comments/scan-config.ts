import { createScanRecord, findEnd, findLineEnd, type ScannedSource, skipEscapedText } from "./scanned-source.ts";

const CONFIG_COMMENT = /^(\s*)#(?![{[])|(\s)# /;
const INI_COMMENT = /^(\s*)[#;](?![{[])|(\s)# /;
const CSS_QUOTES = `"'`;
const KDL_RAW_STRING = /^r?(#+)"/;

export function scanHashConfig(text: string): ScannedSource {
  return scanConfigLines(text, CONFIG_COMMENT);
}

export function scanIni(text: string): ScannedSource {
  return scanConfigLines(text, INI_COMMENT);
}

function scanConfigLines(text: string, commentPattern: RegExp): ScannedSource {
  const record = createScanRecord(text);
  let lineStart = 0;
  for (const line of text.split("\n")) {
    const withoutStrings = line.replace(/"(\\.|[^"\\])*"|'[^']*'/g, (quoted) => "x".repeat(quoted.length));
    const found = commentPattern.exec(withoutStrings);
    if (found !== null) {
      record.addComment(lineStart + found.index + found[0].search(/[#;]/), lineStart + line.length);
    }
    lineStart += line.length + 1;
  }
  return record.finish();
}

export function scanCss(text: string): ScannedSource {
  return scanSlashConfig(text, ["/*"], CSS_QUOTES);
}

export function scanKdl(text: string): ScannedSource {
  return scanSlashConfig(text, ["/*", "//", "/-"], '"');
}

export function scanSlashCss(text: string): ScannedSource {
  return scanSlashConfig(text, ["/*", "//"], CSS_QUOTES);
}

function scanSlashConfig(text: string, markers: readonly string[], quotes: string): ScannedSource {
  const record = createScanRecord(text);
  let index = 0;
  while (index < text.length) {
    const character = text.charAt(index);
    const isUrl = text.startsWith("://", index - 1);
    const marker = isUrl ? undefined : markers.find((each) => text.startsWith(each, index));
    const rawString = KDL_RAW_STRING.exec(text.slice(index, index + 20));
    if (marker !== undefined) {
      const end = marker === "/*" ? findEnd(text, "*/", index + 2) : findLineEnd(text, index);
      record.addComment(index, end);
      index = end;
    } else if (rawString !== null) index = findEnd(text, `"${rawString[1]}`, index + rawString[0].length);
    else if (quotes.includes(character)) index = skipEscapedText(text, index, character);
    else index += 1;
  }
  return record.finish();
}

export function scanMarkdown(text: string): ScannedSource {
  const record = createScanRecord(text);
  const codeFenceOrComment = /^```[\s\S]*?^```|`[^`\n]*`|<!--[\s\S]*?-->/gm;
  for (const found of text.matchAll(codeFenceOrComment)) {
    const end = found.index + found[0].length;
    if (found[0].startsWith("<!--")) record.addComment(found.index, end);
    else record.blankText(found.index, end);
  }
  return record.finish();
}

export function scanNothing(text: string): ScannedSource {
  return { comments: [], code: text };
}
