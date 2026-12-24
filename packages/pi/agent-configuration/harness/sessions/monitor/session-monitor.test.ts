import { describe, expect, test } from "bun:test";
import { tmpdir } from "node:os";
import { canReportSession } from "./monitor-state.ts";
import { readGitBranch } from "./publish-session.ts";

describe("canReportSession", () => {
  test("print, RPC and JSON subagents never report as interactive sessions", () => {
    expect(canReportSession("tui", true)).toBe(true);
    for (const mode of ["print", "rpc", "json"]) expect(canReportSession(mode, true)).toBe(false);
    expect(canReportSession("tui", false)).toBe(false);
  });
});

describe("readGitBranch", () => {
  test("non-Git projects do not show a conversation-tree branch", async () => {
    expect(await readGitBranch(tmpdir())).toBe("no git");
  });
});
