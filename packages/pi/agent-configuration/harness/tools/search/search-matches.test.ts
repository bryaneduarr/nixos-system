import { afterAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBackendExecutor } from "../backend-tools.test-double.ts";
import type { ToolCancellation } from "../tool-process.ts";
import { fdMatches, rgMatches, structuralMatches } from "./search-matches.ts";
import { searchRepo } from "./search-repo.ts";
import { toSearchRequest } from "./search-request.ts";

const UNCANCELLABLE = { kind: "uncancellable" } as const;
const workspace = await mkdtemp(join(tmpdir(), "search-matches-"));
await mkdir(join(workspace, "src"));
await writeFile(join(workspace, "src", "login.ts"), "login(user);\n");

afterAll(() => rm(workspace, { recursive: true, force: true }));

function requestWith(query: string, cancellation: ToolCancellation) {
  return { cwd: workspace, query, scope: { kind: "workspace" }, cancellation } as const;
}

async function withoutSearchPrograms<Result>(search: () => Promise<Result>): Promise<Result> {
  const searchPath = process.env.PATH;
  process.env.PATH = workspace;
  try {
    return await search();
  } finally {
    process.env.PATH = searchPath;
  }
}

describe("a search that did not run is not an empty result", () => {
  test("a missing program is a failure", async () => {
    const request = requestWith("login", UNCANCELLABLE);
    const outcomes = await withoutSearchPrograms(() =>
      Promise.all([fdMatches(request), rgMatches(request), structuralMatches(request)]),
    );
    expect(outcomes.map((outcome) => outcome.completed)).toEqual([false, false, false]);
  });

  test("a cancelled search is a failure", async () => {
    const cancelled = { kind: "abortable", signal: AbortSignal.abort() } as const;
    expect(await rgMatches(requestWith("login", cancelled))).toEqual({ completed: false, reason: "cancelled" });
  });

  test("a query without matches completes with none", async () => {
    expect(await rgMatches(requestWith("absent", UNCANCELLABLE))).toEqual({ completed: true, matches: [] });
    expect(await fdMatches(requestWith("absent", UNCANCELLABLE))).toEqual({ completed: true, matches: [] });
  });
});

describe("search paths", () => {
  const environment = { cwd: workspace, backend: createBackendExecutor({}), cancellation: UNCANCELLABLE };

  test("a path with a mention sign is searched", async () => {
    const text = await searchRepo(toSearchRequest({ query: "login", kind: "text", path: "@src" }, environment));
    expect(text).toContain("src/login.ts:1");
  });

  test("a failed search tells the reason", async () => {
    const request = toSearchRequest({ query: "login", kind: "text" }, environment);
    expect(await withoutSearchPrograms(() => searchRepo(request))).toStartWith("Search failed: ");
  });
});
