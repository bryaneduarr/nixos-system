import { describe, expect, test } from "bun:test";
import { ANSI_ESCAPE } from "../cards/card-text.ts";
import type { ProviderUsage } from "../providers/provider-usage.ts";
import { SPINNER_TEXT } from "../terminal/terminal-output.ts";
import { buildHelpText, JSON_WITH_WATCH_MESSAGE } from "./command-arguments.ts";
import { failedUsage, okUsage, PIPED, runAgentsWith, TERMINAL } from "./run-agents.test-double.ts";
import { decideExitCode, WATCH_REQUIRES_TERMINAL_MESSAGE } from "./run-agents.ts";
import { buildUsageJson } from "./usage-json.ts";

describe("runAgents", () => {
  test("prints help and exits 0 when no arguments are given", async () => {
    const outcome = await runAgentsWith([], { ...PIPED, usages: [okUsage] });
    expect(outcome).toEqual({ exitCode: 0, stdout: `${buildHelpText()}\n`, stderr: "", requestedProviders: [] });
  });

  test("prints help and exits 0 for --help and -h", async () => {
    for (const flag of ["--help", "-h"]) {
      const outcome = await runAgentsWith([flag], { ...PIPED, usages: [okUsage] });
      expect(outcome.exitCode).toBe(0);
      expect(outcome.stdout).toBe(`${buildHelpText()}\n`);
    }
  });

  test("reports an unknown argument on stderr with the help hint and exits 2", async () => {
    const outcome = await runAgentsWith(["--nope"], { ...PIPED, usages: [okUsage] });
    expect(outcome.exitCode).toBe(2);
    expect(outcome.stdout).toBe("");
    expect(outcome.stderr).toContain('Unknown argument "--nope".');
    expect(outcome.stderr.endsWith("Run agents --help.\n")).toBe(true);
  });

  test("rejects --json without --usage", async () => {
    const outcome = await runAgentsWith(["--json"], { ...PIPED, usages: [okUsage] });
    expect(outcome.exitCode).toBe(2);
    expect(outcome.stderr).toContain("--json can only be used with --usage.");
  });

  test("rejects --json combined with --watch before reading usage", async () => {
    const outcome = await runAgentsWith(["--usage", "--json", "--watch"], { ...TERMINAL, usages: [okUsage] });
    expect(outcome.exitCode).toBe(2);
    expect(outcome.stderr).toContain(JSON_WITH_WATCH_MESSAGE);
    expect(outcome.requestedProviders).toEqual([]);
  });

  test("rejects --watch when standard output is not a terminal", async () => {
    const outcome = await runAgentsWith(["--usage", "--watch"], { ...PIPED, usages: [okUsage] });
    expect(outcome.exitCode).toBe(2);
    expect(outcome.stderr).toContain(WATCH_REQUIRES_TERMINAL_MESSAGE);
    expect(outcome.requestedProviders).toEqual([]);
  });

  test("rejects --watch when standard input is not a terminal", async () => {
    const outcome = await runAgentsWith(["--usage", "--watch"], { ...TERMINAL, stdinIsTTY: false, usages: [okUsage] });
    expect(outcome.exitCode).toBe(2);
    expect(outcome.stderr).toContain(WATCH_REQUIRES_TERMINAL_MESSAGE);
    expect(outcome.requestedProviders).toEqual([]);
  });

  test("rejects an unknown provider before reading usage", async () => {
    const outcome = await runAgentsWith(["--usage", "--provider", "nope"], { ...PIPED, usages: [okUsage] });
    expect(outcome.exitCode).toBe(2);
    expect(outcome.requestedProviders).toEqual([]);
  });

  test("reads only the providers named by --provider", async () => {
    const outcome = await runAgentsWith(["--usage", "--provider", "opencode"], { ...PIPED, usages: [okUsage] });
    expect(outcome.exitCode).toBe(0);
    expect(outcome.requestedProviders).toEqual([["opencode"]]);
  });
});

describe("runAgents usage output", () => {
  test("prints usage cards without colors or a spinner when output is piped", async () => {
    const outcome = await runAgentsWith(["--usage"], { ...PIPED, usages: [okUsage] });
    expect(outcome.exitCode).toBe(0);
    expect(outcome.stdout).toContain("Claude Code");
    expect(outcome.stdout).not.toContain(ANSI_ESCAPE);
    expect(outcome.stderr).toBe("");
  });

  test("prints JSON and exits 1 when every provider failed", async () => {
    const outcome = await runAgentsWith(["--usage", "--json"], { ...PIPED, usages: [failedUsage] });
    expect(outcome.exitCode).toBe(1);
    expect(outcome.stdout).toBe(`${buildUsageJson([failedUsage])}\n`);
    expect(outcome.stderr).toBe("");
  });

  test("shows the spinner on stderr only when stderr is a terminal", async () => {
    const outcome = await runAgentsWith(["--usage"], { ...TERMINAL, usages: [okUsage] });
    expect(outcome.stderr).toContain(SPINNER_TEXT);
    expect(outcome.stdout).toContain("Claude Code");
  });

  test("never shows the spinner for JSON output", async () => {
    const outcome = await runAgentsWith(["--usage", "--json"], { ...TERMINAL, usages: [okUsage] });
    expect(outcome.stderr).toBe("");
  });

  test("colors cards on a terminal", async () => {
    const outcome = await runAgentsWith(["--usage"], { ...TERMINAL, usages: [okUsage] });
    expect(outcome.stdout).toContain(ANSI_ESCAPE);
  });

  test("turns colors off on a terminal when NO_COLOR is set", async () => {
    const outcome = await runAgentsWith(["--usage"], {
      ...TERMINAL,
      usages: [okUsage],
      environment: { NO_COLOR: "1" },
    });
    expect(outcome.stdout).not.toContain(ANSI_ESCAPE);
  });
});

const signedOutUsage: ProviderUsage = {
  status: "not-signed-in",
  provider: "claude",
  message: "Example sign-in message.",
};

describe("decideExitCode", () => {
  test("returns success when no provider was requested", () => {
    expect(decideExitCode([])).toBe(0);
  });

  test("returns success when at least one provider is usable", () => {
    expect(decideExitCode([failedUsage, okUsage])).toBe(0);
  });

  test("returns failure when every requested provider failed", () => {
    expect(decideExitCode([failedUsage, signedOutUsage])).toBe(1);
  });

  test("returns failure when the only requested provider failed", () => {
    expect(decideExitCode([failedUsage])).toBe(1);
  });
});
