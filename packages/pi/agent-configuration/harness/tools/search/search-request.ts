import { type Static, Type } from "typebox";
import type { BackendToolExecutor } from "../backend-tools.ts";
import { normalizeToolPath } from "../tool-paths.ts";
import type { ToolCancellation } from "../tool-process.ts";
import type { GitHistoryRequest } from "./search-repo.ts";

const SEARCH_KINDS = ["auto", "text", "file", "symbol", "references", "structural", "history"] as const;
const DEFAULT_SEARCH_KIND = "auto";
const DEFAULT_SEARCH_LIMIT = 20;

export const SearchParamsSchema = Type.Object({
  query: Type.String({
    description: "Text, filename, symbol, structural pattern, or commit text to find.",
  }),
  kind: Type.Optional(
    Type.Enum(SEARCH_KINDS, {
      type: "string",
      description: `Search strategy. Defaults to ${DEFAULT_SEARCH_KIND}, which combines text and filename search. file uses fuzzy fff ranking, symbol asks the language server and tree-sitter for definitions, references lists callers.`,
    }),
  ),
  path: Type.Optional(Type.String({ description: "Optional directory or file to scope the search." })),
  limit: Type.Optional(
    Type.Integer({
      minimum: 1,
      maximum: 100,
      description: `Maximum results per section. Defaults to ${DEFAULT_SEARCH_LIMIT}.`,
    }),
  ),
});

export interface SearchMatch {
  readonly file: string;
  readonly line: number;
  readonly text: string;
}

export interface MixedSearchResult {
  readonly query: string;
  readonly strategyLabel: string;
  readonly files: readonly string[];
  readonly matches: readonly SearchMatch[];
  readonly limit: number;
}

export type SearchScope =
  | {
      readonly kind: "path";
      readonly path: string;
    }
  | {
      readonly kind: "workspace";
    };

export interface SearchCommandRequest {
  readonly cwd: string;
  readonly query: string;
  readonly scope: SearchScope;
  readonly cancellation: ToolCancellation;
}

interface SearchEnvironment {
  readonly cwd: string;
  readonly backend: BackendToolExecutor;
  readonly cancellation: ToolCancellation;
}

export type SearchKind = (typeof SEARCH_KINDS)[number];

type SearchParameters = Static<typeof SearchParamsSchema>;

export interface SearchRequest extends GitHistoryRequest {
  readonly kind: SearchKind;
  readonly backend: BackendToolExecutor;
}

export interface SearchResultSections {
  readonly query: string;
  readonly strategyLabel: string;
  readonly files: readonly string[];
  readonly tests: readonly SearchMatch[];
  readonly references: readonly SearchMatch[];
  readonly definitions: readonly SearchMatch[];
  readonly limit: number;
}

export function toSearchRequest(parameters: SearchParameters, environment: SearchEnvironment): SearchRequest {
  const { cwd, backend, cancellation } = environment;
  return {
    cwd,
    query: parameters.query,
    kind: parameters.kind ?? DEFAULT_SEARCH_KIND,
    scope: parameters.path ? { kind: "path", path: normalizeToolPath(parameters.path) } : { kind: "workspace" },
    limit: parameters.limit ?? DEFAULT_SEARCH_LIMIT,
    cancellation,
    backend,
  };
}
