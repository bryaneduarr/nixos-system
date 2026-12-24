import type { ProviderUsage } from "../providers/provider-usage.ts";

const JSON_INDENT_SPACES = 2;

function toUsageJsonItem(usage: ProviderUsage) {
  const { provider, status } = usage;
  if (usage.status !== "ok") return { provider, status, plan: null, windows: [], message: usage.message };
  return {
    provider,
    status,
    plan: usage.plan.state === "reported" ? usage.plan.name : null,
    windows: usage.windows.map(({ label, percentRemaining, resetsAt }) => ({ label, percentRemaining, resetsAt })),
    message: null,
  };
}

export function buildUsageJson(usages: readonly ProviderUsage[]): string {
  return JSON.stringify(usages.map(toUsageJsonItem), null, JSON_INDENT_SPACES);
}
