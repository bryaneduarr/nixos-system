import { z } from "zod";
import { buildUsageWindow, type PlanReport, type ProviderUsage } from "./provider-usage.ts";
import {
  type ProviderEnvironment,
  type ProviderLogin,
  requestProviderUsage,
  type UsageProvider,
} from "./request-provider-usage.ts";

export const CLAUDE_CREDENTIALS_RELATIVE_PATH = ".claude/.credentials.json";
export const CLAUDE_USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const WEEKLY_LABEL = "Weekly";
const WEEKLY_SCOPED_KIND = "weekly_scoped";
const LABEL_BY_LIMIT_KIND: ReadonlyMap<string, string> = new Map([
  ["session", "5-hour"],
  ["weekly_all", WEEKLY_LABEL],
]);

const credentialsFileSchema = z.object({
  claudeAiOauth: z.object({
    accessToken: z.string().min(1),
    expiresAt: z.number(),
    subscriptionType: z.string(),
  }),
});

const storedAccessTokenSchema = z.object({ claudeAiOauth: z.object({ accessToken: z.string().min(1) }) });

const usageLimitSchema = z.object({
  kind: z.string(),
  percent: z.number(),
  resets_at: z.iso.datetime({ offset: true }),
  scope: z.object({ model: z.object({ display_name: z.string() }) }).nullable(),
});

const usageBodySchema = z.object({ limits: z.array(usageLimitSchema) });

type ClaudeUsageLimit = Readonly<z.output<typeof usageLimitSchema>>;

export function describePlanName(reportedPlanName: string): PlanReport {
  const planName = reportedPlanName.trim();
  return planName === "" ? { state: "unreported" } : { state: "reported", name: planName };
}

function classifyClaudeLogin(rawLogin: unknown, now: Date): ProviderLogin {
  const credentialsFile = credentialsFileSchema.safeParse(rawLogin);
  if (!credentialsFile.success) {
    const hasAccessToken = storedAccessTokenSchema.safeParse(rawLogin).success;
    return { state: hasAccessToken ? "unreadable" : "not-signed-in" };
  }
  const { accessToken, expiresAt, subscriptionType } = credentialsFile.data.claudeAiOauth;
  if (expiresAt <= now.getTime()) return { state: "login-expired" };
  return {
    state: "signed-in",
    headers: { Authorization: `Bearer ${accessToken}`, "anthropic-beta": "oauth-2025-04-20" },
    plan: describePlanName(subscriptionType),
  };
}

function describeLimitLabel({ kind, scope }: ClaudeUsageLimit): string {
  if (kind === WEEKLY_SCOPED_KIND && scope !== null) return `${WEEKLY_LABEL} ${scope.model.display_name}`;
  return LABEL_BY_LIMIT_KIND.get(kind) ?? kind;
}

const claudeProvider: UsageProvider<z.output<typeof usageBodySchema>> = {
  id: "claude",
  usageName: "Claude",
  loginRelativePath: CLAUDE_CREDENTIALS_RELATIVE_PATH,
  usageUrl: CLAUDE_USAGE_URL,
  signInMessage: "Sign in to Claude Code by running `claude`.",
  loginExpiredMessage: "Claude Code login expired. Sign in again by running `claude`.",
  loginUnreadableMessage: "Claude Code credentials could not be read. Sign in again with `claude`.",
  bodySchema: usageBodySchema,
  classifyLogin: classifyClaudeLogin,
  buildWindows: ({ limits }) =>
    limits.map((limit) => buildUsageWindow(describeLimitLabel(limit), limit.percent, limit.resets_at)),
};

export function fetchClaudeUsage(environment: ProviderEnvironment): Promise<ProviderUsage> {
  return requestProviderUsage(claudeProvider, environment);
}
