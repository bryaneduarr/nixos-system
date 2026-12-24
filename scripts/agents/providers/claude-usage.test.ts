import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describePlanName, fetchClaudeUsage } from "./claude-usage.ts";
import {
  CLAUDE_TEST_NOW,
  claudeCredentialsText,
  claudeUsageBody,
  createFakeFetch,
  FICTIONAL_ACCESS_TOKEN,
  ONE_HOUR_MS,
  writeClaudeCredentials,
} from "./provider-responses.test-double.ts";

let homeDirectory: string;

beforeEach(async () => {
  homeDirectory = await mkdtemp(join(tmpdir(), "claude-usage-"));
});

afterEach(async () => {
  await rm(homeDirectory, { recursive: true, force: true });
});

async function fetchClaudeUsageWith(credentialsText: string | null, status = 200, body: unknown = claudeUsageBody) {
  if (credentialsText !== null) await writeClaudeCredentials(homeDirectory, credentialsText);
  const { fetchUrl, requests } = createFakeFetch(status, () => body);
  const usage = await fetchClaudeUsage({ homeDirectory, now: CLAUDE_TEST_NOW, fetchUrl });
  expect(JSON.stringify(usage)).not.toContain(FICTIONAL_ACCESS_TOKEN);
  return { usage, requests };
}

describe("fetchClaudeUsage with a usable login", () => {
  test("reports every limit window and the plan", async () => {
    const { usage } = await fetchClaudeUsageWith(claudeCredentialsText());

    expect(usage).toEqual({
      status: "ok",
      provider: "claude",
      plan: { state: "reported", name: "max" },
      windows: [
        { label: "5-hour", percentRemaining: 97, resetsAt: "2026-10-25T16:00:00.000Z" },
        { label: "Weekly", percentRemaining: 96, resetsAt: "2026-11-01T00:00:00.000Z" },
        { label: "Weekly Fable", percentRemaining: 100, resetsAt: "2026-11-01T00:00:00.000Z" },
      ],
    });
  });

  test("requests the usage endpoint with the bearer token and beta header", async () => {
    const { requests } = await fetchClaudeUsageWith(claudeCredentialsText());

    expect(requests).toEqual([
      {
        url: "https://api.anthropic.com/api/oauth/usage",
        options: {
          headers: {
            Authorization: `Bearer ${FICTIONAL_ACCESS_TOKEN}`,
            "anthropic-beta": "oauth-2025-04-20",
          },
        },
      },
    ]);
  });

  test("reports no plan when the subscription type is blank", async () => {
    const { usage } = await fetchClaudeUsageWith(claudeCredentialsText("  "));

    expect(usage).toMatchObject({ status: "ok", plan: { state: "unreported" } });
  });

  test("reports an expired login without calling the usage endpoint", async () => {
    const { usage, requests } = await fetchClaudeUsageWith(claudeCredentialsText("max", CLAUDE_TEST_NOW.getTime() - 1));

    expect(usage).toMatchObject({ status: "login-expired", provider: "claude" });
    expect(requests).toEqual([]);
  });

  test("reports an expired login when the access token expires exactly now", async () => {
    const { usage, requests } = await fetchClaudeUsageWith(claudeCredentialsText("max", CLAUDE_TEST_NOW.getTime()));

    expect(usage).toMatchObject({ status: "login-expired", provider: "claude" });
    expect(requests).toEqual([]);
  });

  test.each([401, 403])("reports an expired login when the endpoint answers HTTP %i", async (status) => {
    const { usage } = await fetchClaudeUsageWith(claudeCredentialsText(), status, {});

    expect(usage).toMatchObject({ status: "login-expired", provider: "claude" });
  });
});

describe("fetchClaudeUsage without a usable login or response", () => {
  test("reports not signed in when the credentials file is missing", async () => {
    const { usage, requests } = await fetchClaudeUsageWith(null);

    expect(usage).toMatchObject({
      status: "not-signed-in",
      provider: "claude",
      message: expect.stringContaining("claude"),
    });
    expect(requests).toEqual([]);
  });

  test("reports not signed in when the credentials hold no access token", async () => {
    const credentialsWithoutToken = JSON.stringify({
      claudeAiOauth: { expiresAt: CLAUDE_TEST_NOW.getTime() + ONE_HOUR_MS, subscriptionType: "max" },
    });
    const { usage, requests } = await fetchClaudeUsageWith(credentialsWithoutToken);

    expect(usage).toMatchObject({ status: "not-signed-in", provider: "claude" });
    expect(requests).toEqual([]);
  });

  test("reports an error without leaking the token for credentials that are not valid JSON", async () => {
    const { usage, requests } = await fetchClaudeUsageWith(
      `{"claudeAiOauth": {"accessToken": "${FICTIONAL_ACCESS_TOKEN}"`,
    );

    expect(usage).toMatchObject({ status: "error", provider: "claude" });
    expect(requests).toEqual([]);
  });

  test("reports an error without leaking the token when the access token has an unexpected shape", async () => {
    const credentialsWithBadShape = JSON.stringify({
      claudeAiOauth: { accessToken: FICTIONAL_ACCESS_TOKEN, subscriptionType: "max" },
    });
    const { usage, requests } = await fetchClaudeUsageWith(credentialsWithBadShape);

    expect(usage).toMatchObject({ status: "error", provider: "claude" });
    expect(requests).toEqual([]);
  });

  test("reports an error with the status code when the endpoint fails", async () => {
    const { usage } = await fetchClaudeUsageWith(claudeCredentialsText(), 500, { error: "internal" });

    expect(usage).toMatchObject({ status: "error", provider: "claude", message: expect.stringContaining("500") });
  });

  test("reports an error when the request never completes", async () => {
    await writeClaudeCredentials(homeDirectory, claudeCredentialsText());
    const usage = await fetchClaudeUsage({
      homeDirectory,
      now: CLAUDE_TEST_NOW,
      fetchUrl: async () => {
        throw new Error("connection reset");
      },
    });

    expect(usage).toMatchObject({ status: "error", provider: "claude" });
    expect(JSON.stringify(usage)).not.toContain(FICTIONAL_ACCESS_TOKEN);
  });

  test("reports an error when the usage body does not match the expected format", async () => {
    const { usage } = await fetchClaudeUsageWith(claudeCredentialsText(), 200, { limits: "not-a-list" });

    expect(usage).toMatchObject({ status: "error", provider: "claude" });
  });
});

describe("describePlanName", () => {
  test("reports the plan name as provided", () => {
    expect(describePlanName("max")).toEqual({ state: "reported", name: "max" });
  });

  test("trims surrounding whitespace from the plan name", () => {
    expect(describePlanName("  plus  ")).toEqual({ state: "reported", name: "plus" });
  });

  test.each(["", "   ", "\t\n"])("reports no plan for the blank plan name %j", (planName) => {
    expect(describePlanName(planName)).toEqual({ state: "unreported" });
  });
});
