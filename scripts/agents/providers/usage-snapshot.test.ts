import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { CLAUDE_USAGE_URL } from "./claude-usage.ts";
import { OPENCODE_SIGN_IN_MESSAGE, OPENCODE_USAGE_URL } from "./opencode-usage.ts";
import {
  CLAUDE_TEST_NOW,
  claudeCredentialsText,
  createFakeFetch,
  opencodeAuthText,
  usageBodyForUrl,
  writeClaudeCredentials,
  writeOpenCodeAuth,
} from "./provider-responses.test-double.ts";
import { fetchProviderUrlWithBun, type ProviderEnvironment } from "./request-provider-usage.ts";
import {
  createProviderEnvironment,
  fetchAllUsages,
  PROVIDER_UNEXPECTED_FAILURE_MESSAGE,
  readUsageSnapshot,
  resolveHomeDirectory,
} from "./usage-snapshot.ts";

function createRecordingEnvironment(homeDirectory: string) {
  const { fetchUrl, requests } = createFakeFetch(200, usageBodyForUrl);
  const environment: ProviderEnvironment = { homeDirectory, now: CLAUDE_TEST_NOW, fetchUrl };
  return { environment, listFetchedUrls: () => requests.map((request) => request.url) };
}

describe("fetchAllUsages", () => {
  let homeDirectory: string;

  beforeEach(async () => {
    homeDirectory = await mkdtemp(join(tmpdir(), "fetch-all-usages-"));
    await writeClaudeCredentials(homeDirectory, claudeCredentialsText());
  });

  afterEach(async () => {
    await rm(homeDirectory, { recursive: true, force: true });
  });

  test("starts only the requested providers", async () => {
    const recording = createRecordingEnvironment(homeDirectory);

    await fetchAllUsages(["claude"], recording.environment);

    expect(recording.listFetchedUrls()).toEqual([CLAUDE_USAGE_URL]);
  });

  test("returns one usage per requested provider in display order", async () => {
    await writeOpenCodeAuth(homeDirectory, opencodeAuthText());
    const recording = createRecordingEnvironment(homeDirectory);

    const usages = await fetchAllUsages(["opencode", "claude", "claude"], recording.environment);

    expect(usages.map((usage) => usage.provider)).toEqual(["claude", "opencode"]);
  });

  test("reports OpenCode Go as not signed in when Pi holds no key", async () => {
    const recording = createRecordingEnvironment(homeDirectory);

    const usages = await fetchAllUsages(["opencode"], recording.environment);

    expect(usages).toEqual([{ status: "not-signed-in", provider: "opencode", message: OPENCODE_SIGN_IN_MESSAGE }]);
    expect(recording.listFetchedUrls()).toEqual([]);
  });

  test("requests OpenCode Go usage once Pi holds a key", async () => {
    await writeOpenCodeAuth(homeDirectory, opencodeAuthText());
    const recording = createRecordingEnvironment(homeDirectory);

    const usages = await fetchAllUsages(["opencode"], recording.environment);

    expect(usages.map((usage) => usage.status)).toEqual(["ok"]);
    expect(recording.listFetchedUrls()).toEqual([OPENCODE_USAGE_URL]);
  });

  test("turns an unexpected rejection into an error that omits its message", async () => {
    const recording = createRecordingEnvironment(homeDirectory);
    const failingEnvironment: ProviderEnvironment = {
      ...recording.environment,
      get now(): Date {
        throw new Error("example-internal-detail");
      },
    };

    const usages = await fetchAllUsages(["claude"], failingEnvironment);

    expect(usages).toEqual([{ status: "error", provider: "claude", message: PROVIDER_UNEXPECTED_FAILURE_MESSAGE }]);
    expect(JSON.stringify(usages)).not.toContain("example-internal-detail");
  });

  test("resolves Claude and OpenCode together once pending requests complete", async () => {
    await writeOpenCodeAuth(homeDirectory, opencodeAuthText());
    const requestStarted = Promise.withResolvers<void>();
    const releaseRequests = Promise.withResolvers<void>();
    const environment: ProviderEnvironment = {
      homeDirectory,
      now: CLAUDE_TEST_NOW,
      fetchUrl: async (url) => {
        requestStarted.resolve();
        await releaseRequests.promise;
        return { status: 200, json: async () => usageBodyForUrl(url) };
      },
    };

    const usagesRequest = fetchAllUsages(["claude", "opencode"], environment);
    await requestStarted.promise;
    releaseRequests.resolve();

    expect((await usagesRequest).map((usage) => usage.status)).toEqual(["ok", "ok"]);
  });
});

describe("createProviderEnvironment", () => {
  test("uses an absolute home directory, the given time, and the Bun fetch adapter", () => {
    const now = new Date("2026-10-25T12:00:00Z");

    const environment = createProviderEnvironment(now);

    expect(isAbsolute(environment.homeDirectory)).toBe(true);
    expect(environment.now).toBe(now);
    expect(environment.fetchUrl).toBe(fetchProviderUrlWithBun);
  });
});

const FALLBACK_HOME_DIRECTORY = "/example/fallback-home";

describe("resolveHomeDirectory", () => {
  test("uses the HOME variable when it is set", () => {
    expect(resolveHomeDirectory("/example/home", FALLBACK_HOME_DIRECTORY)).toBe("/example/home");
  });

  test("falls back to the operating system home directory when HOME is unset", () => {
    expect(resolveHomeDirectory(undefined, FALLBACK_HOME_DIRECTORY)).toBe(FALLBACK_HOME_DIRECTORY);
  });

  test("falls back to the operating system home directory when HOME is empty", () => {
    expect(resolveHomeDirectory("", FALLBACK_HOME_DIRECTORY)).toBe(FALLBACK_HOME_DIRECTORY);
  });
});

const FIRST_READ_MILLISECONDS = Date.parse("2026-10-25T12:00:00Z");
const REFRESH_INTERVAL_MILLISECONDS = 60_000;
const NO_PROVIDERS = [] as const;

function createClockAdvancingPerRead(): () => Date {
  let nextMilliseconds = FIRST_READ_MILLISECONDS;
  return () => {
    const readTime = new Date(nextMilliseconds);
    nextMilliseconds += REFRESH_INTERVAL_MILLISECONDS;
    return readTime;
  };
}

describe("readUsageSnapshot", () => {
  test("stamps every read with the moment that read started", async () => {
    const readNow = createClockAdvancingPerRead();

    const firstSnapshot = await readUsageSnapshot(NO_PROVIDERS, readNow);
    const secondSnapshot = await readUsageSnapshot(NO_PROVIDERS, readNow);

    expect(firstSnapshot.now.getTime()).toBe(FIRST_READ_MILLISECONDS);
    expect(secondSnapshot.now.getTime()).toBe(FIRST_READ_MILLISECONDS + REFRESH_INTERVAL_MILLISECONDS);
  });
});
