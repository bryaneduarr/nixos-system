import { Type } from "typebox";
import { pathExists, resolveToolPath } from "../tool-paths.ts";
import { COMMAND_NOT_FOUND_EXIT_CODE, type ExecResult, parseJsonLine, runArgv } from "../tool-process.ts";
import type { SearchCommandRequest, SearchMatch, SearchScope } from "./search-request.ts";
import { EMPTY_LINE_TEXT } from "./search-result.ts";

const AFTER_FIRST_LINE_PATTERN = /\r?\n[\s\S]*$/;

const AstGrepEventSchema = Type.Object({
  file: Type.String(),
  lines: Type.Optional(Type.String()),
  range: Type.Object({
    start: Type.Object({
      line: Type.Number(),
    }),
  }),
});

const RgEventSchema = Type.Object({
  type: Type.String(),
  data: Type.Object({
    path: Type.Object({
      text: Type.String(),
    }),
    line_number: Type.Number(),
    lines: Type.Union([
      Type.Object({
        text: Type.String(),
      }),
      Type.Object({
        bytes: Type.String(),
      }),
    ]),
  }),
});

const RG_ERROR_EXIT_CODE = 2;

export type SearchOutcome<Match> =
  | { readonly completed: true; readonly matches: readonly Match[] }
  | { readonly completed: false; readonly reason: string };

function toSearchOutcome<Match>(result: ExecResult, matches: readonly Match[]): SearchOutcome<Match> {
  if (result.killed) return { completed: false, reason: "cancelled" };
  const errorText = result.stderr.trim();
  const isFailed = result.code === COMMAND_NOT_FOUND_EXIT_CODE || (result.code !== 0 && errorText !== "");
  return isFailed && matches.length === 0 ? { completed: false, reason: errorText } : { completed: true, matches };
}

export async function fdMatches(request: SearchCommandRequest): Promise<SearchOutcome<string>> {
  const { cwd, query, scope, cancellation } = request;
  const isPathQuery = query.includes("/");
  const argv: readonly [string, ...string[]] = [
    "fd",
    "--type",
    "f",
    "--hidden",
    "--exclude",
    ".git",
    "--exclude",
    "node_modules",
    "--fixed-strings",
    ...(isPathQuery ? ["--full-path"] : []),
    query,
    scope.kind === "path" ? scope.path : ".",
  ];
  const result = await runArgv(cwd, argv, cancellation);
  const files = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (line.startsWith("./") ? line.slice(2) : line));
  return toSearchOutcome(result, files);
}

export async function isMissingPath(cwd: string, path: string): Promise<boolean> {
  return !(await pathExists(resolveToolPath(cwd, path)));
}

function rgArgv(query: string, scope: SearchScope, isLiteral: boolean): readonly [string, ...string[]] {
  return [
    "rg",
    "--json",
    "-n",
    "--no-messages",
    ...(isLiteral ? ["--fixed-strings"] : []),
    "-e",
    query,
    ...(scope.kind === "path" ? ["--", scope.path] : []),
  ];
}

function parseRgMatches(stdout: string): SearchMatch[] {
  const matches: SearchMatch[] = [];
  for (const rawLine of stdout.split("\n")) {
    if (!rawLine.trim()) continue;
    const parsedLine = parseJsonLine(rawLine, RgEventSchema);
    if (!parsedLine.valid || parsedLine.event.type !== "match") continue;
    const event = parsedLine.event;
    const lineText = "text" in event.data.lines ? event.data.lines.text : EMPTY_LINE_TEXT;
    matches.push({
      file: event.data.path.text,
      line: event.data.line_number,
      text: lineText.replace(/\r?\n$/, ""),
    });
  }
  return matches;
}

export async function rgMatches(request: SearchCommandRequest): Promise<SearchOutcome<SearchMatch>> {
  const { cwd, query, scope, cancellation } = request;
  const result = await runArgv(cwd, rgArgv(query, scope, false), cancellation);
  const matches = parseRgMatches(result.stdout);
  const isRejectedPattern = result.code === RG_ERROR_EXIT_CODE && matches.length === 0;
  if (!isRejectedPattern) return toSearchOutcome(result, matches);

  const literalResult = await runArgv(cwd, rgArgv(query, scope, true), cancellation);
  return toSearchOutcome(literalResult, parseRgMatches(literalResult.stdout));
}

export async function structuralMatches(request: SearchCommandRequest): Promise<SearchOutcome<SearchMatch>> {
  const { cwd, query, scope, cancellation } = request;
  const argv: readonly [string, ...string[]] = [
    "ast-grep",
    "run",
    "--pattern",
    query,
    "--json=stream",
    ...(scope.kind === "path" ? [scope.path] : []),
  ];
  const result = await runArgv(cwd, argv, cancellation);
  const matches: SearchMatch[] = [];
  for (const rawLine of result.stdout.split("\n")) {
    if (!rawLine.trim()) continue;
    const parsedLine = parseJsonLine(rawLine, AstGrepEventSchema);
    if (!parsedLine.valid) continue;
    const event = parsedLine.event;
    matches.push({
      file: event.file,
      line: event.range.start.line + 1,
      text: event.lines === undefined ? EMPTY_LINE_TEXT : event.lines.replace(AFTER_FIRST_LINE_PATTERN, ""),
    });
  }
  return toSearchOutcome(result, matches);
}
