import { runArgv } from "../tool-process.ts";
import { backendSearch } from "./backend-search.ts";
import { fdMatches, isMissingPath, rgMatches, structuralMatches } from "./search-matches.ts";
import type { SearchCommandRequest, SearchRequest } from "./search-request.ts";
import {
  formatMixedResult,
  formatSearchResult,
  isDefinitionLine,
  SEARCH_FAILURE_PREFIX,
  SEARCH_STRATEGY_LABEL,
  uniqueByLocation,
} from "./search-result.ts";

export interface GitHistoryRequest extends SearchCommandRequest {
  readonly limit: number;
}

async function gitHistory(request: GitHistoryRequest): Promise<string> {
  const { cwd, query, scope, limit, cancellation } = request;
  const argv: readonly [string, ...string[]] = [
    "git",
    "log",
    `-S${query}`,
    `-n${limit}`,
    "--oneline",
    ...(scope.kind === "path" ? ["--", scope.path] : []),
  ];
  const result = await runArgv(cwd, argv, cancellation);
  if (result.code !== 0) {
    return `History unavailable: ${result.stderr.trim() || "not a git repository"}`;
  }
  const lines = result.stdout.trim().split("\n").filter(Boolean);
  if (lines.length === 0) return `History:\nno commits touching "${query}"`;
  return `History:\n${lines.join("\n")}\n\nAdditional commits omitted: ${Math.max(0, lines.length - limit)}`;
}

function searchFailure(reason: string): string {
  return `${SEARCH_FAILURE_PREFIX}${reason}`;
}

async function searchFiles(request: SearchRequest): Promise<string> {
  const { query, limit } = request;
  const outcome = await fdMatches(request);
  if (!outcome.completed) return searchFailure(outcome.reason);
  const files = outcome.matches;
  const shown = files.slice(0, limit);
  if (shown.length === 0) return `No files matching: ${query}`;
  const omitted = Math.max(0, files.length - limit);
  const omittedNote = omitted > 0 ? `\n\nAdditional files omitted: ${omitted}` : "";
  return `Files:\n${shown.join("\n")}${omittedNote}`;
}

async function searchStructural(request: SearchRequest): Promise<string> {
  const { query, limit } = request;
  const structural = await structuralMatches(request);
  if (!structural.completed) return searchFailure(structural.reason);
  if (structural.matches.length === 0) {
    const text = await rgMatches(request);
    if (!text.completed) return searchFailure(text.reason);
    if (text.matches.length === 0) return `No structural matches for: ${query}`;
    return formatSearchResult({
      query,
      strategyLabel: "structural (no AST matches; text fallback)",
      files: [],
      tests: [],
      references: uniqueByLocation(text.matches),
      definitions: [],
      limit,
    });
  }
  const files = await fdMatches(request);
  return formatMixedResult({
    query,
    strategyLabel: "structural",
    files: files.completed ? files.matches : [],
    matches: uniqueByLocation(structural.matches),
    limit,
  });
}

async function searchSymbols(request: SearchRequest): Promise<string> {
  const { query, limit } = request;
  const text = await rgMatches(request);
  if (!text.completed) return searchFailure(text.reason);
  const matches = uniqueByLocation(text.matches);
  const definitions = matches.filter((match) => isDefinitionLine(match.text, query));
  const hasDefinitions = definitions.length > 0;
  return formatSearchResult({
    query,
    strategyLabel: hasDefinitions ? "symbol" : "symbol (no declaration found; showing text matches)",
    files: [],
    tests: [],
    references: hasDefinitions ? definitions : matches,
    definitions: [],
    limit,
  });
}

async function searchText(request: SearchRequest): Promise<string> {
  const { query, kind, limit } = request;
  const text = await rgMatches(request);
  if (!text.completed) return searchFailure(text.reason);
  const matches = uniqueByLocation(text.matches);
  if (kind === "text") return formatMixedResult({ query, strategyLabel: kind, files: [], matches, limit });

  const files = await fdMatches(request);
  if (files.completed) return formatMixedResult({ query, strategyLabel: kind, files: files.matches, matches, limit });
  if (matches.length === 0) return searchFailure(files.reason);
  return formatMixedResult({ query, strategyLabel: kind, files: [], matches, limit });
}

export async function searchRepo(rawRequest: SearchRequest): Promise<string> {
  const request = { ...rawRequest, query: rawRequest.query.trim() };
  const { cwd, query, scope, limit } = request;

  if (!query) return "No query provided.";
  if (limit <= 0) return "Limit must be greater than zero.";
  if (scope.kind === "path" && (await isMissingPath(cwd, scope.path))) return `Path not found: ${scope.path}`;

  if (request.kind === "history") return gitHistory(request);

  const engineResult = await backendSearch(request);
  if (engineResult.found) return `${SEARCH_STRATEGY_LABEL}${engineResult.label}\n\n${engineResult.text}`;

  if (request.kind === "structural") return searchStructural(request);
  if (request.kind === "file") return searchFiles(request);
  if (request.kind === "symbol") return searchSymbols(request);
  if (request.kind === "references") return searchText({ ...request, kind: "text" });
  return searchText(request);
}
