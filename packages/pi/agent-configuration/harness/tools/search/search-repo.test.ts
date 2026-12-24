import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBackendExecutor, type RecordedBackendCall } from "../backend-tools.test-double.ts";
import { backendSearch } from "./backend-search.ts";
import { searchRepo } from "./search-repo.ts";
import { type SearchKind, type SearchRequest, toSearchRequest } from "./search-request.ts";
import { formatSearchResult, locationKey } from "./search-result.ts";

const environment = {
  cwd: "/tmp/project",
  backend: createBackendExecutor({}),
  cancellation: { kind: "uncancellable" },
} as const;

const NO_CANCELLATION = { kind: "uncancellable" } as const;
const NO_ENGINES = createBackendExecutor({});
const workspace = await mkdtemp(join(tmpdir(), "search-repo-"));

function requestFor(kind: SearchKind, answers: Readonly<Record<string, string>>, calls: RecordedBackendCall[]) {
  return {
    cwd: "/tmp",
    query: "login",
    kind,
    scope: { kind: "path", path: "src" },
    limit: 5,
    cancellation: { kind: "uncancellable" },
    backend: createBackendExecutor(answers, calls),
  } satisfies SearchRequest;
}

describe("formatSearchResult", () => {
  test("separates definitions, tests, and references", () => {
    const output = formatSearchResult({
      query: "sample",
      strategyLabel: "auto",
      files: ["src/sample.ts"],
      tests: [{ file: "tests/sample.test.ts", line: 4, text: "sample" }],
      references: [{ file: "src/sample.ts", line: 8, text: "sample" }],
      definitions: [{ file: "src/sample.ts", line: 2, text: "function sample()" }],
      limit: 10,
    });
    expect(output).toContain("Definition:\nsrc/sample.ts:2");
    expect(output).toContain("Files:\nsrc/sample.ts");
    expect(output).toContain("Tests:\ntests/sample.test.ts");
    expect(output).toContain("References:\nsrc/sample.ts:8");
  });

  test("reports omitted matches", () => {
    const output = formatSearchResult({
      query: "sample",
      strategyLabel: "text",
      files: ["one.ts", "two.ts"],
      tests: [],
      references: [],
      definitions: [],
      limit: 1,
    });
    expect(output).toContain("Additional matches omitted: 1");
  });
});

test("joins the file and the line", () => {
  expect(locationKey({ file: "src/sample.ts", line: 8, text: "sample" })).toBe("src/sample.ts:8");
});

test("applies the default strategy, workspace scope, and limit", () => {
  const request = toSearchRequest({ query: "login" }, environment);
  expect(request.kind).toBe("auto");
  expect(request.scope).toEqual({ kind: "workspace" });
  expect(request.limit).toBe(20);
});

test("keeps the requested strategy, path scope, and limit", () => {
  const request = toSearchRequest({ query: "login", kind: "file", path: "src", limit: 5 }, environment);
  expect(request.kind).toBe("file");
  expect(request.scope).toEqual({ kind: "path", path: "src" });
  expect(request.limit).toBe(5);
});

test("file search uses fff with the scope and limit", async () => {
  const calls: RecordedBackendCall[] = [];
  const result = await backendSearch(requestFor("file", { find: "src/login.ts" }, calls));
  expect(result).toEqual({ found: true, label: "file (fff)", text: "src/login.ts" });
  expect(calls).toEqual([{ toolName: "find", toolArguments: { pattern: "login", limit: 5, path: "src" } }]);
});

test("symbol search prefers the language server and falls back to tree-sitter", async () => {
  const withServer = await backendSearch(
    requestFor("symbol", { lsp_workspace_symbols: "login src/login.ts:1", find_definition: "unused" }, []),
  );
  expect(withServer).toEqual({ found: true, label: "symbol (language server)", text: "login src/login.ts:1" });

  const withoutServer = await backendSearch(requestFor("symbol", { find_definition: "src/login.ts:1" }, []));
  expect(withoutServer).toEqual({ found: true, label: "symbol (tree-sitter)", text: "src/login.ts:1" });
});

test("reports no answer when no engine is available", async () => {
  expect(await backendSearch(requestFor("references", {}, []))).toEqual({ found: false });
  expect(await backendSearch(requestFor("text", { find: "unused" }, []))).toEqual({ found: false });
});

describe("searchRepo", () => {
  beforeAll(async () => {
    await mkdir(join(workspace, "src", "auth"), { recursive: true });
    await writeFile(join(workspace, "src", "auth", "login.ts"), "export function login() {\n  useLogin(user);\n}\n");
  });

  afterAll(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  test("reports a missing path instead of no matches", async () => {
    const output = await searchRepo({
      cwd: workspace,
      query: "login",
      kind: "text",
      scope: { kind: "path", path: "missing/folder" },
      limit: 10,
      cancellation: NO_CANCELLATION,
      backend: NO_ENGINES,
    });
    expect(output).toBe("Path not found: missing/folder");
  });

  test("falls back to literal matching for an invalid regular expression", async () => {
    const output = await searchRepo({
      cwd: workspace,
      query: "useLogin(",
      kind: "text",
      scope: { kind: "workspace" },
      limit: 10,
      cancellation: NO_CANCELLATION,
      backend: NO_ENGINES,
    });
    expect(output).toContain("src/auth/login.ts:2");
  });

  test("finds files by a query that contains a folder path", async () => {
    const output = await searchRepo({
      cwd: workspace,
      query: "src/auth",
      kind: "file",
      scope: { kind: "workspace" },
      limit: 10,
      cancellation: NO_CANCELLATION,
      backend: NO_ENGINES,
    });
    expect(output).toBe("Files:\nsrc/auth/login.ts");
  });
});
