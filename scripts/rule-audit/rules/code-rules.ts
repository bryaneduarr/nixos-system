import { findLineNumber, type SourceFile } from "../project/source-file.ts";
import type { Finding, Rule } from "./finding.ts";
import { findLongParameterLists } from "./parameter-lists.ts";

interface LineRule {
  readonly rule: Rule;
  readonly pattern: RegExp;
  readonly detail: string;
}

const EMPTY_VALUE = String.raw`(""|''|\`\`|0(?![\w.]))`;
const FABRICATED_DEFAULT = new RegExp(
  [
    String.raw`(\?\?|\|\|)\s*${EMPTY_VALUE}`,
    String.raw`(===|==)\s*(undefined|null)\s*\?\s*${EMPTY_VALUE}\s*:`,
    String.raw`(!==|!=)\s*(undefined|null)\s*\?[^:]*:\s*${EMPTY_VALUE}`,
    String.raw`\[\s*\w+\s*=\s*${EMPTY_VALUE}\s*\]`,
  ].join("|"),
);

const TYPESCRIPT_RULES: readonly LineRule[] = [
  {
    rule: "explicit-any",
    pattern: /[:<,|&([]\s*any\b(?!\s*[(:.])|\bas any\b|\b(Type\.Any|z\.any)\(/,
    detail: "Use of any",
  },
  { rule: "fabricated-default", pattern: FABRICATED_DEFAULT, detail: "Invented default" },
  { rule: "definite-assignment", pattern: /\b(let|var|readonly|private|public)\s+\w+!\s*:/, detail: "Unchecked `!:`" },
];
const TYPE_ASSERTION = /[\w)\]}"'`]\s+as\s+(?!const\b)[\w{([<"'`]/;
const KEY_REMAPPING = /\[\s*\w+\s+in\b.*\bas\b/;
const MODULE_CLAUSE_START = /^\s*(import\b|export\s+(type\s+)?\{|export\s+\*)/;
const MODULE_CLAUSE_END = /;\s*$|\bfrom\b/;
const DEFAULT_CLAUSE = /^\s*default\s*:/;
const NEVER_CHECK = /\bsatisfies\s+never\b|:\s*never\b/;
const DEFAULT_CLAUSE_LINES = 4;

const SUPPRESSED_ERROR = /@ts-(ignore|nocheck)|@ts-expect-error\s*(\*\/)?$|@diagnostic\s+disable/;

const NIX_RULES: readonly LineRule[] = [
  { rule: "nix-scope", pattern: /\brec\s*\{/, detail: "`rec` set" },
  { rule: "nix-loose-type", pattern: /\btypes\.(anything|unspecified|attrs)\b/, detail: "Loose option type" },
];
const NIX_SOURCE_RULES: readonly LineRule[] = [
  ...NIX_RULES,
  { rule: "nix-impure", pattern: /\bbuiltins\.(getEnv|currentSystem)\b/, detail: "Impure builtin" },
];
const UNNAMED_SCOPE = /\bwith\s+[\w.]+;(?!\s*\[)/g;
const NIX_TEST = ".test.nix";

function applyLineRules(file: SourceFile, rules: readonly LineRule[]): readonly Finding[] {
  return file.codeLines.flatMap((code, index) =>
    rules
      .filter(({ pattern }) => pattern.test(code))
      .map(({ rule, detail }) => ({ path: file.path, line: index + 1, rule, detail })),
  );
}

function checkAssertions({ path, codeLines }: SourceFile): readonly Finding[] {
  let inModuleClause = false;
  return codeLines.flatMap((code, index) => {
    const startsInClause = inModuleClause || MODULE_CLAUSE_START.test(code);
    inModuleClause = startsInClause && !MODULE_CLAUSE_END.test(code);
    if (startsInClause || KEY_REMAPPING.test(code) || !TYPE_ASSERTION.test(code)) return [];
    return [{ path, line: index + 1, rule: "type-assertion", detail: "Cast" }];
  });
}

function checkDefaults({ path, codeLines }: SourceFile): readonly Finding[] {
  return codeLines.flatMap((code, index) => {
    const body = codeLines.slice(index, index + DEFAULT_CLAUSE_LINES).join("\n");
    if (!DEFAULT_CLAUSE.test(code) || NEVER_CHECK.test(body)) return [];
    return [{ path, line: index + 1, rule: "unchecked-default", detail: "`default:` hides new cases" }];
  });
}

function checkSuppressions({ path, text, comments }: SourceFile): readonly Finding[] {
  return comments
    .filter((comment) => SUPPRESSED_ERROR.test(comment.text))
    .map((comment) => {
      return { path, line: findLineNumber(text, comment.start), rule: "suppressed-error", detail: "Hidden diagnostic" };
    });
}

function checkParameters({ path, codeLines }: SourceFile): readonly Finding[] {
  return findLongParameterLists(codeLines.join("\n")).map(({ line, count, names }) => {
    return { path, line, rule: "positional-parameters", detail: `${count} parameters (${names})` };
  });
}

function checkNix(file: SourceFile): readonly Finding[] {
  const code = file.codeLines.join("\n");
  const scopes = [...code.matchAll(UNNAMED_SCOPE)].map((found): Finding => {
    const line = findLineNumber(code, found.index);
    return { path: file.path, line, rule: "nix-scope", detail: "`with` outside a package list" };
  });
  return [...applyLineRules(file, file.path.endsWith(NIX_TEST) ? NIX_RULES : NIX_SOURCE_RULES), ...scopes];
}

export function checkCode(file: SourceFile): readonly Finding[] {
  if (file.path.endsWith(".nix")) return checkNix(file);
  if (file.path.endsWith(".lua")) return checkSuppressions(file);
  if (!file.path.endsWith(".ts")) return [];
  return [
    ...applyLineRules(file, TYPESCRIPT_RULES),
    ...checkAssertions(file),
    ...checkDefaults(file),
    ...checkSuppressions(file),
    ...checkParameters(file),
  ];
}
