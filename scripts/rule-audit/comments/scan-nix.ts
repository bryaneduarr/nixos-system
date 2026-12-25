import { scanCss, scanHashConfig, scanKdl, scanNothing } from "./scan-config.ts";
import { scanLua } from "./scan-lua.ts";
import { scanShell } from "./scan-shell.ts";
import {
  type Comment,
  createScanRecord,
  findEnd,
  findLineEnd,
  type ScannedSource,
  type ScanSource,
} from "./scanned-source.ts";

const EMBEDDED_LANGUAGES: readonly (readonly [RegExp, ScanSource])[] = [
  [/\b(description|longDescription|message)\s*=\s*$/, scanNothing],
  [/(?<![a-zA-Z])lua|Lua/, scanLua],
  [/\.css|\bstyle\b/i, scanCss],
  [/\.kdl/, scanKdl],
  [/\.(conf|toml|ini|ya?ml|desktop|service)\b|extraConfig|\bprofileExtra\b/, scanHashConfig],
];
const CSS_RULE = /^\s*[#.*@\w][^{}\n=$]*\{\n\s+[\w-]+:\s/m;
const FILE_CONTENT_ATTRIBUTE = /^\s*text\s*=\s*$/;
const LINES_BEFORE_CONTENT = 8;

const INDENTED_ESCAPES: readonly (readonly [string, string])[] = [
  ["'''", "x''"],
  ["''$", "xx$"],
  ["''\\", "xxxx"],
  ["$$", "$$"],
];

function selectEmbeddedScanner(text: string, start: number, content: string): ScanSource {
  if (CSS_RULE.test(content)) return scanCss;
  const linesBefore = text.slice(0, start).split("\n").slice(-LINES_BEFORE_CONTENT);
  const openingLine = linesBefore.slice(-1).join("");
  const isFileContent = FILE_CONTENT_ATTRIBUTE.test(openingLine);
  const owningLine = isFileContent ? /"\S+"\s*=/ : /[\w"]\s*=(?!=)/;
  const context = linesBefore
    .filter((line) => owningLine.test(line))
    .slice(-1)
    .join("");
  const language = EMBEDDED_LANGUAGES.find(([pattern]) => pattern.test(context));
  return language === undefined ? scanShell : language[1];
}

export function scanNix(text: string): ScannedSource {
  const record = createScanRecord(text);

  const readInterpolation = (start: number): number => readCode(start + 2) + 1;

  const readIndentedString = (start: number): number => {
    const content: string[] = [];
    let index = start + 2;
    while (index < text.length) {
      const matched = INDENTED_ESCAPES.find(([written]) => text.startsWith(written, index));
      if (matched !== undefined) {
        content.push(matched[1]);
        index += matched[1].length;
      } else if (text.startsWith("''", index)) break;
      else if (text.startsWith("${", index)) {
        const end = readInterpolation(index);
        content.push("x".repeat(end - index));
        index = end;
      } else {
        record.blankText(index, index + 1);
        content.push(text.charAt(index));
        index += 1;
      }
    }
    const embedded = content.join("");
    const { comments } = selectEmbeddedScanner(text, start, embedded)(embedded);
    const shebangStart = embedded.search(/\S/);
    const isShebang = (comment: Comment): boolean => comment.start === shebangStart && comment.text.startsWith("#!");
    record.addEmbeddedComments(
      start + 2,
      comments.filter((comment) => !isShebang(comment)),
    );
    return index + 2;
  };

  const readQuotedString = (start: number): number => {
    let index = start + 1;
    while (index < text.length && text[index] !== '"') {
      const isEscape = text[index] === "\\" || text.startsWith("$$", index);
      const isInterpolation = !isEscape && text.startsWith("${", index);
      const end = isInterpolation ? readInterpolation(index) : index + (isEscape ? 2 : 1);
      if (!isInterpolation) record.blankText(index, end);
      index = end;
    }
    return index + 1;
  };

  const readToken = (index: number): number => {
    if (text[index] === '"') return readQuotedString(index);
    if (text.startsWith("''", index) && !/\w/.test(text.charAt(index - 1))) return readIndentedString(index);
    const isBlock = text.startsWith("/*", index);
    if (text[index] !== "#" && !isBlock) return index + 1;
    const end = isBlock ? findEnd(text, "*/", index + 2) : findLineEnd(text, index);
    record.addComment(index, end);
    return end;
  };

  function readCode(start: number): number {
    let index = start;
    let openBraces = 0;
    while (index < text.length) {
      if (text[index] === "{") openBraces += 1;
      if (text[index] === "}") openBraces -= 1;
      if (openBraces < 0 && start > 0) return index;
      index = readToken(index);
    }
    return index;
  }

  readCode(0);
  return record.finish();
}
