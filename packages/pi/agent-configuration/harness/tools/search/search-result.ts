import { escapeRegExp } from "../../values/text-lines.ts";
import type { MixedSearchResult, SearchMatch, SearchResultSections } from "./search-request.ts";

const DEFINITION_KEYWORDS = [
  "function",
  "class",
  "interface",
  "type",
  "enum",
  "const",
  "let",
  "var",
  "def",
  "func",
  "fn",
  "struct",
  "trait",
  "impl",
  "record",
];

export const EMPTY_LINE_TEXT = "";
export const SEARCH_FAILURE_PREFIX = "Search failed: ";
export const SEARCH_STRATEGY_LABEL = "Strategy: ";

function isBareIdentifier(query: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$.-]*$/.test(query.trim());
}

export function isDefinitionLine(line: string, query: string): boolean {
  if (!isBareIdentifier(query)) return false;
  const name = escapeRegExp(query.trim());
  const keyword = DEFINITION_KEYWORDS.join("|");
  const patterns = [
    new RegExp(`\\b(?:${keyword})\\s+${name}\\b`),
    new RegExp(`\\b${name}\\s*[:=]\\s*(?:async\\s*)?(?:function\\b|\\()`),
    new RegExp(`\\b${name}\\s*\\([^)]*\\)\\s*[:{]`),
  ];
  return patterns.some((pattern) => pattern.test(line));
}

function isTestFile(file: string): boolean {
  const isInTestDirectory = /(^|\/)(__tests__|tests?|spec)\//i.test(file);
  const hasTestFileName = /\.(test|spec)\.[cm]?[jt]sx?$/i.test(file);
  return isInTestDirectory || hasTestFileName;
}

export function locationKey(match: SearchMatch): string {
  return `${match.file}:${match.line}`;
}

function formatLocations(matches: readonly SearchMatch[], limit: number): string {
  return matches.slice(0, limit).map(locationKey).join("\n");
}

export function formatSearchResult(sections: SearchResultSections): string {
  const { query, strategyLabel, files, tests, references, definitions, limit } = sections;
  const output: string[] = [];
  const shownIds = new Set<string>();

  const push = (title: string, body: string) => {
    if (body) output.push(`${title}:\n${body}`);
  };

  if (definitions.length > 0) {
    const shown = definitions.slice(0, limit);
    for (const match of shown) shownIds.add(locationKey(match));
    push("Definition", formatLocations(shown, limit));
  }

  if (files.length > 0) {
    const shown = files.slice(0, limit);
    for (const file of shown) shownIds.add(file);
    push("Files", shown.join("\n"));
  }

  if (tests.length > 0) {
    const shown = tests.slice(0, limit);
    for (const match of shown) shownIds.add(locationKey(match));
    const testFiles = [...new Set(shown.map((match) => match.file))];
    push("Tests", testFiles.join("\n"));
  }

  const uniqueReferences = references.filter((match) => !shownIds.has(locationKey(match)));
  if (uniqueReferences.length > 0) {
    push("References", formatLocations(uniqueReferences, limit));
  }

  if (output.length === 0) return `No matches for: ${query}`;

  const shownCount =
    Math.min(definitions.length, limit) +
    Math.min(files.length, limit) +
    Math.min(tests.length, limit) +
    Math.min(uniqueReferences.length, limit);
  const totalCount = definitions.length + files.length + tests.length + uniqueReferences.length;
  const omitted = Math.max(0, totalCount - shownCount);
  if (omitted > 0) output.push(`Additional matches omitted: ${omitted}`);

  return `search "${query}" (${strategyLabel})\n\n${output.join("\n\n")}`;
}

export function formatMixedResult(result: MixedSearchResult): string {
  const { query, strategyLabel, files, matches, limit } = result;
  const definitions = matches.filter((match) => isDefinitionLine(match.text, query));
  const tests = matches.filter((match) => isTestFile(match.file));
  const references = matches.filter((match) => !isDefinitionLine(match.text, query) && !isTestFile(match.file));
  return formatSearchResult({ query, strategyLabel, files, tests, references, definitions, limit });
}

export function uniqueByLocation(matches: readonly SearchMatch[]): SearchMatch[] {
  const seen = new Set<string>();
  const result: SearchMatch[] = [];
  for (const match of matches) {
    const key = locationKey(match);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(match);
  }
  return result;
}
