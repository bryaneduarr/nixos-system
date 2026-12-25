import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { findLineNumber, type SourceFile } from "../project/source-file.ts";
import type { Finding } from "./finding.ts";

const MAXIMUM_LINES = 200;
const PREVIEW_LENGTH = 60;
const LAYOUT_SYMBOLS =
  "\u00a1\u00b2\u00b3\u00a4\u20ac\u00bc\u00bd\u00be\u2018\u2019\u00a5\u00d7\u00f7\u00ab\u00bb\u00b6\u00b4\u00ac\u00b5\u00bf\u00b9\u00a3\u00a7\u00b0\u00a2\u00a6\u00a8\u00a9\u00ae";
const LAYOUT_LETTERS =
  "\u00c0-\u00c5\u00c6\u00c7\u00c8-\u00cf\u00d0-\u00d6\u00d8-\u00df\u00e0-\u00e5\u00e6\u00e7\u00e8-\u00ef\u00f0-\u00f6\u00f8-\u00ff";
const UNTYPABLE = new RegExp(`[^\\t\\n\\r\\x20-\\x7e${LAYOUT_SYMBOLS}${LAYOUT_LETTERS}]`, "u");
const MARKDOWN_LINK = /\]\(([^)\s]+)(?:\s+["'(][^\n]*?["')])?\s*\)/g;
const EXTERNAL_LINK = /^([a-z][\w+.-]*:|#)|[<>$*]/i;
const PYTHON_SHEBANG = /^#!.*\b(python|uv run)/;
const SECRETS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{50})/,
  /\bsk-(ant|proj|or)-[\w-]{24}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[abpr]-[\w-]{20}/,
];

function checkLength({ path, lines }: SourceFile): readonly Finding[] {
  if (lines.length <= MAXIMUM_LINES) return [];
  return [{ path, line: MAXIMUM_LINES + 1, rule: "file-length", detail: `${lines.length} lines` }];
}

function checkComments({ path, text, forbiddenComments }: SourceFile): readonly Finding[] {
  return forbiddenComments.map((comment) => {
    const preview = comment.text.replace(/\s+/g, " ").slice(0, PREVIEW_LENGTH);
    return { path, line: findLineNumber(text, comment.start), rule: "comment", detail: `Comment "${preview}"` };
  });
}

function checkLines({ path, lines }: SourceFile): readonly Finding[] {
  return lines.flatMap((text, index) => {
    const line = index + 1;
    const findings: Finding[] = [];
    const untypable = UNTYPABLE.exec(text);
    if (untypable !== null) {
      const codes = Array.from(untypable[0], (character) => character.codePointAt(0)).filter(
        (code) => code !== undefined,
      );
      const detail = `Character U+${codes.map((code) => code.toString(16).toUpperCase().padStart(4, "0")).join()}`;
      findings.push({ path, line, rule: "character", detail });
    }
    if (SECRETS.some((pattern) => pattern.test(text))) {
      findings.push({ path, line, rule: "secret", detail: "Text shaped like a key or token" });
    }
    return findings;
  });
}

function checkLanguage({ path, text }: SourceFile): readonly Finding[] {
  if (!path.endsWith(".py") && !PYTHON_SHEBANG.test(text)) return [];
  return [{ path, line: 1, rule: "python", detail: "Python program" }];
}

function decodeTarget(target: string): string {
  try {
    return decodeURI(target);
  } catch {
    return target;
  }
}

function checkLinks(root: string, { path, codeLines }: SourceFile): readonly Finding[] {
  if (!path.endsWith(".md")) return [];
  return codeLines.flatMap((text, index) =>
    [...text.matchAll(MARKDOWN_LINK)]
      .flatMap(([, target]) => (target === undefined || EXTERNAL_LINK.test(target) ? [] : [target]))
      .filter((target) => !existsSync(join(root, dirname(path), decodeTarget(target.replace(/#.*/, "")))))
      .map((target) => ({ path, line: index + 1, rule: "broken-link", detail: `Link to ${target}` })),
  );
}

export function checkText(root: string, file: SourceFile): readonly Finding[] {
  return [
    ...checkLength(file),
    ...checkLanguage(file),
    ...checkComments(file),
    ...checkLines(file),
    ...checkLinks(root, file),
  ];
}
