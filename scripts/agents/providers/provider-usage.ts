import { z } from "zod";

export const PROVIDER_ORDER = ["claude", "opencode"] as const;
export const MIN_PERCENT = 0;
export const MAX_PERCENT = 100;

export const resetsAtSchema = z.iso.datetime();

export type ProviderId = (typeof PROVIDER_ORDER)[number];

export const PROVIDER_DISPLAY_NAMES: Readonly<Record<ProviderId, string>> = {
  claude: "Claude Code",
  opencode: "OpenCode Go",
};

export interface UsageWindow {
  readonly label: string;
  readonly percentRemaining: number;
  readonly resetsAt: string;
}

export type PlanReport = { readonly state: "reported"; readonly name: string } | { readonly state: "unreported" };

export interface OkProviderUsage {
  readonly status: "ok";
  readonly provider: ProviderId;
  readonly plan: PlanReport;
  readonly windows: readonly UsageWindow[];
}

export type MessageUsageStatus = "not-signed-in" | "login-expired" | "error";

export interface MessageProviderUsage {
  readonly status: MessageUsageStatus;
  readonly provider: ProviderId;
  readonly message: string;
}

export type ProviderUsage = OkProviderUsage | MessageProviderUsage;

export function buildUsageWindow(label: string, usedPercent: number, resetsAt: string): UsageWindow {
  return {
    label,
    percentRemaining: convertUsedToRemainingPercent(usedPercent),
    resetsAt: new Date(resetsAt).toISOString(),
  };
}

export function convertUsedToRemainingPercent(usedPercent: number): number {
  return Math.min(MAX_PERCENT, Math.max(MIN_PERCENT, MAX_PERCENT - usedPercent));
}
