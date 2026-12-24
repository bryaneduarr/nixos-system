import { type Static, Type } from "typebox";

export const ReadParamsSchema = Type.Object({
  path: Type.String({ description: "File to read." }),
  offset: Type.Optional(Type.Integer({ minimum: 1, description: "First line to read (1-based)." })),
  limit: Type.Optional(Type.Integer({ minimum: 1, description: "Maximum number of lines to return." })),
  symbol: Type.Optional(Type.String({ description: "Return the body of a named symbol." })),
});

const DEFAULT_READ_LINES = 120;
export const MAX_READ_CHARS = 12_000;
export const LARGE_FILE_LINES = 250;
export const LARGE_FILE_BYTES = 12_000;
export const STRUCTURE_SYMBOL_LIMIT = 60;
export const STRUCTURE_HEAD_LINES = 30;
export const SYMBOL_SCAN_LINE_LIMIT = 40;
export const SYMBOL_FALLBACK_LINE_SPAN = 120;
export const OUTLINE_MAX_LINES = 80;
export const DECLARATION_KEYWORDS = "function|class|interface|type|enum|const|let|var|def|func|fn|struct|trait|impl";
export const DECLARATION_MODIFIERS = "(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?";
export const METHOD_MODIFIERS = "(?:public|private|protected|static|async|get|set|readonly|override|\\s)*";

export const SYMBOL_DECLARATION_PATTERN = new RegExp(
  `^\\s*${DECLARATION_MODIFIERS}(?:${DECLARATION_KEYWORDS})\\s+([A-Za-z_$][A-Za-z0-9_$]*)`,
);

export const METHOD_DECLARATION_PATTERN = new RegExp(`^\\s*${METHOD_MODIFIERS}([A-Za-z_$][A-Za-z0-9_$]*)\\s*\\(`);
export const INDENTED_LINE_PATTERN = /^\s{2,}/;

export interface LoadedFile {
  readonly displayPath: string;
  readonly absolutePath: string;
  readonly content: string;
  readonly lines: readonly string[];
}

type ReadParameters = Static<typeof ReadParamsSchema>;

type ReadSelection =
  | { readonly kind: "symbol"; readonly symbol: string }
  | { readonly kind: "lines"; readonly startLine: number; readonly lineCount: number }
  | { readonly kind: "automatic" };

export interface ReadRequest {
  readonly cwd: string;
  readonly path: string;
  readonly selection: ReadSelection;
}

export type SymbolLineLookup = { readonly found: true; readonly name: string } | { readonly found: false };

export type SymbolRangeLookup =
  | { readonly found: true; readonly start: number; readonly end: number }
  | { readonly found: false };

export function toReadSelection(params: ReadParameters): ReadSelection {
  const symbol = params.symbol;
  if (symbol !== undefined && symbol.trim() !== "") {
    return { kind: "symbol", symbol };
  }
  const isAutomatic = params.offset === undefined && params.limit === undefined;
  if (isAutomatic) {
    return { kind: "automatic" };
  }
  return {
    kind: "lines",
    startLine: Math.max(1, params.offset ?? 1),
    lineCount: Math.max(1, params.limit ?? DEFAULT_READ_LINES),
  };
}
