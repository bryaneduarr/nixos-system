import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { CLAUDE_CREDENTIALS_RELATIVE_PATH } from "./claude-usage.ts";
import { OPENCODE_AUTH_RELATIVE_PATH, OPENCODE_USAGE_URL } from "./opencode-usage.ts";
import type { FetchProviderUrl, ProviderHttpRequestOptions } from "./request-provider-usage.ts";

interface RecordedRequest {
  readonly url: string;
  readonly options: ProviderHttpRequestOptions;
}

export const FICTIONAL_ACCESS_TOKEN = "example-access-token";
export const FICTIONAL_OPENCODE_KEY = "example-api-key";
export const CLAUDE_TEST_NOW = new Date("2026-10-25T12:00:00Z");
export const ONE_HOUR_MS = 60 * 60 * 1000;

export const claudeUsageBody = {
  five_hour: { utilization: 3, resets_at: "2026-10-25T16:00:00.000000+00:00" },
  limits: [
    {
      kind: "session",
      group: "session",
      percent: 3,
      severity: "ok",
      resets_at: "2026-10-25T16:00:00+00:00",
      scope: null,
      is_active: true,
    },
    {
      kind: "weekly_all",
      group: "weekly",
      percent: 4,
      severity: "ok",
      resets_at: "2026-11-01T00:00:00+00:00",
      scope: null,
      is_active: true,
    },
    {
      kind: "weekly_scoped",
      group: "weekly",
      percent: 0,
      severity: "ok",
      resets_at: "2026-11-01T00:00:00+00:00",
      scope: { model: { id: null, display_name: "Fable" }, surface: null },
      is_active: true,
    },
  ],
};

export const opencodeUsageBody = {
  usage: {
    rolling: { status: "ok", percent: 0, resetsAt: "2026-10-26T20:36:20.000Z" },
    weekly: { status: "ok", percent: 0, resetsAt: "2026-11-02T00:00:00.000Z" },
    monthly: { status: "ok", percent: 5, resetsAt: "2026-11-21T15:22:05.000Z" },
  },
};

export function createFakeFetch(status: number, answerUrl: (url: string) => unknown) {
  const requests: RecordedRequest[] = [];
  const fetchUrl: FetchProviderUrl = async (url, options) => {
    requests.push({ url, options });
    return { status, json: async () => answerUrl(url) };
  };
  return { fetchUrl, requests };
}

export function usageBodyForUrl(url: string): typeof claudeUsageBody | typeof opencodeUsageBody {
  return url === OPENCODE_USAGE_URL ? opencodeUsageBody : claudeUsageBody;
}

export function claudeCredentialsText(subscriptionType = "max", expiresAt = CLAUDE_TEST_NOW.getTime() + ONE_HOUR_MS) {
  return JSON.stringify({
    claudeAiOauth: {
      accessToken: FICTIONAL_ACCESS_TOKEN,
      expiresAt,
      subscriptionType,
      rateLimitTier: "default_claude_max_5x",
    },
    unrelatedSetting: { enabled: true },
  });
}

export function opencodeAuthText(apiKey = FICTIONAL_OPENCODE_KEY): string {
  return JSON.stringify({
    anthropic: { type: "oauth", access: "example-access-token", refresh: "example-refresh-token", expires: 1 },
    "opencode-go": { type: "api_key", key: apiKey },
    "other-provider": "unexpected-shape",
  });
}

async function writeLogin(loginPath: string, loginText: string): Promise<void> {
  await mkdir(dirname(loginPath), { recursive: true });
  await writeFile(loginPath, loginText);
}

export function writeClaudeCredentials(homeDirectory: string, credentialsText: string): Promise<void> {
  return writeLogin(join(homeDirectory, CLAUDE_CREDENTIALS_RELATIVE_PATH), credentialsText);
}

export function writeOpenCodeAuth(homeDirectory: string, authText: string): Promise<void> {
  return writeLogin(join(homeDirectory, OPENCODE_AUTH_RELATIVE_PATH), authText);
}
