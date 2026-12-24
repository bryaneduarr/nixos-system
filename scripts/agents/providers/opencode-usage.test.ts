import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  fetchOpenCodeUsage,
  OPENCODE_AUTH_UNREADABLE_MESSAGE,
  OPENCODE_LOGIN_EXPIRED_MESSAGE,
  OPENCODE_SIGN_IN_MESSAGE,
} from "./opencode-usage.ts";
import {
  createFakeFetch,
  FICTIONAL_OPENCODE_KEY,
  opencodeAuthText,
  opencodeUsageBody,
  writeOpenCodeAuth,
} from "./provider-responses.test-double.ts";

const NOW = new Date("2026-10-26T12:00:00Z");

let homeDirectory: string;

beforeEach(async () => {
  homeDirectory = await mkdtemp(join(tmpdir(), "opencode-usage-"));
});

afterEach(async () => {
  await rm(homeDirectory, { recursive: true, force: true });
});

async function fetchOpenCodeUsageWith(authText: string | null, status = 200, body: unknown = opencodeUsageBody) {
  if (authText !== null) await writeOpenCodeAuth(homeDirectory, authText);
  const { fetchUrl, requests } = createFakeFetch(status, () => body);
  const usage = await fetchOpenCodeUsage({ homeDirectory, now: NOW, fetchUrl });
  expect(JSON.stringify(usage)).not.toContain(FICTIONAL_OPENCODE_KEY);
  return { usage, requests };
}

describe("fetchOpenCodeUsage with a saved key", () => {
  test("reports the rolling, weekly, and monthly windows and ignores other providers' entries", async () => {
    const { usage } = await fetchOpenCodeUsageWith(opencodeAuthText());

    expect(usage).toEqual({
      status: "ok",
      provider: "opencode",
      plan: { state: "unreported" },
      windows: [
        { label: "5-hour", percentRemaining: 100, resetsAt: "2026-10-26T20:36:20.000Z" },
        { label: "Weekly", percentRemaining: 100, resetsAt: "2026-11-02T00:00:00.000Z" },
        { label: "Monthly", percentRemaining: 95, resetsAt: "2026-11-21T15:22:05.000Z" },
      ],
    });
  });

  test("keeps the raw name of a window it does not recognize", async () => {
    const { usage } = await fetchOpenCodeUsageWith(opencodeAuthText(), 200, {
      usage: { daily: { status: "ok", percent: 10, resetsAt: "2026-10-27T00:00:00.000Z" } },
    });

    expect(usage).toMatchObject({
      status: "ok",
      windows: [{ label: "daily", percentRemaining: 90, resetsAt: "2026-10-27T00:00:00.000Z" }],
    });
  });

  test("reports ok without windows when the usage record is empty", async () => {
    const { usage } = await fetchOpenCodeUsageWith(opencodeAuthText(), 200, { usage: {} });

    expect(usage).toEqual({ status: "ok", provider: "opencode", plan: { state: "unreported" }, windows: [] });
  });

  test("clamps reported percentages to the 0 to 100 range", async () => {
    const { usage } = await fetchOpenCodeUsageWith(opencodeAuthText(), 200, {
      usage: {
        rolling: { status: "ok", percent: -5, resetsAt: "2026-10-26T20:36:20.000Z" },
        weekly: { status: "ok", percent: 120, resetsAt: "2026-11-02T00:00:00.000Z" },
      },
    });

    expect(usage).toMatchObject({
      status: "ok",
      windows: [
        { label: "5-hour", percentRemaining: 100 },
        { label: "Weekly", percentRemaining: 0 },
      ],
    });
  });

  test("requests the usage endpoint with the key as a single bearer header", async () => {
    const { requests } = await fetchOpenCodeUsageWith(opencodeAuthText());

    expect(requests).toEqual([
      {
        url: "https://opencode.ai/zen/go/v1/usage",
        options: { headers: { Authorization: `Bearer ${FICTIONAL_OPENCODE_KEY}` } },
      },
    ]);
  });

  test.each([401, 403])("reports an expired key when the endpoint answers HTTP %i", async (status) => {
    const { usage } = await fetchOpenCodeUsageWith(opencodeAuthText(), status, {
      error: { type: "authentication_error", code: "api_key_expired", message: "example rejection" },
    });

    expect(usage).toEqual({ status: "login-expired", provider: "opencode", message: OPENCODE_LOGIN_EXPIRED_MESSAGE });
  });
});

describe("fetchOpenCodeUsage without a usable key or response", () => {
  test.each([
    { reason: "the auth file is missing", authText: null },
    {
      reason: "only other providers have entries",
      authText: JSON.stringify({ anthropic: { type: "oauth", access: "example-token" } }),
    },
    { reason: "the key is empty", authText: opencodeAuthText("") },
    { reason: "the entry has no key", authText: JSON.stringify({ "opencode-go": { type: "api_key" } }) },
  ])("reports not signed in when $reason", async ({ authText }) => {
    const { usage, requests } = await fetchOpenCodeUsageWith(authText);

    expect(usage).toEqual({ status: "not-signed-in", provider: "opencode", message: OPENCODE_SIGN_IN_MESSAGE });
    expect(requests).toEqual([]);
  });

  test("reports an error without leaking the key when the auth file is not valid JSON", async () => {
    const { usage, requests } = await fetchOpenCodeUsageWith(
      `{"opencode-go": {"type": "api_key", "key": "${FICTIONAL_OPENCODE_KEY}"`,
    );

    expect(usage).toEqual({ status: "error", provider: "opencode", message: OPENCODE_AUTH_UNREADABLE_MESSAGE });
    expect(requests).toEqual([]);
  });

  test.each([
    { "opencode-go": { type: "api_key", key: 42 } },
    { "opencode-go": FICTIONAL_OPENCODE_KEY },
    { "opencode-go": { key: FICTIONAL_OPENCODE_KEY } },
  ])("reports an error without leaking the key when the entry has an unexpected shape", async (entry) => {
    const { usage, requests } = await fetchOpenCodeUsageWith(JSON.stringify(entry));

    expect(usage).toEqual({ status: "error", provider: "opencode", message: OPENCODE_AUTH_UNREADABLE_MESSAGE });
    expect(requests).toEqual([]);
  });

  test("reports an error with the status code when the endpoint fails", async () => {
    const { usage } = await fetchOpenCodeUsageWith(opencodeAuthText(), 500, {
      error: { message: "example internal failure" },
    });

    expect(usage).toEqual({
      status: "error",
      provider: "opencode",
      message: "OpenCode Go usage request failed with HTTP 500.",
    });
  });

  test("reports an error when the request never completes", async () => {
    await writeOpenCodeAuth(homeDirectory, opencodeAuthText());
    const usage = await fetchOpenCodeUsage({
      homeDirectory,
      now: NOW,
      fetchUrl: async () => {
        throw new Error("connection reset");
      },
    });

    expect(usage).toEqual({
      status: "error",
      provider: "opencode",
      message: "OpenCode Go usage could not be fetched because the usage endpoint was unreachable.",
    });
  });

  test.each([
    { usage: "not-a-record" },
    { usage: { rolling: { status: "ok", percent: 1 } } },
    { usage: { rolling: { status: "ok", percent: 1, resetsAt: "not-a-date" } } },
    { status: "ok" },
  ])("reports an error when the usage body does not match the expected format", async (body) => {
    const { usage } = await fetchOpenCodeUsageWith(opencodeAuthText(), 200, body);

    expect(usage).toEqual({
      status: "error",
      provider: "opencode",
      message: "OpenCode Go usage response did not match the expected format.",
    });
  });
});
