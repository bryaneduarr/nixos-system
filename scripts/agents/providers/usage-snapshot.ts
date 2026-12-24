import { homedir } from "node:os";
import { z } from "zod";
import { fetchClaudeUsage } from "./claude-usage.ts";
import { fetchOpenCodeUsage } from "./opencode-usage.ts";
import { PROVIDER_ORDER, type ProviderId, type ProviderUsage } from "./provider-usage.ts";
import { fetchProviderUrlWithBun, type ProviderEnvironment } from "./request-provider-usage.ts";

export const PROVIDER_UNEXPECTED_FAILURE_MESSAGE = "Usage could not be read because of an unexpected error.";

const homeDirectorySchema = z.string().min(1);

const FETCH_USAGE_BY_PROVIDER = {
  claude: fetchClaudeUsage,
  opencode: fetchOpenCodeUsage,
} satisfies Record<ProviderId, (environment: ProviderEnvironment) => Promise<ProviderUsage>>;

interface UsageSnapshot {
  readonly usages: readonly ProviderUsage[];
  readonly now: Date;
}

export type ReadUsageSnapshot = (providers: readonly ProviderId[]) => Promise<UsageSnapshot>;

export function resolveHomeDirectory(homeVariable: unknown, fallbackHomeDirectory: string): string {
  const parsedHome = homeDirectorySchema.safeParse(homeVariable);
  return parsedHome.success ? parsedHome.data : fallbackHomeDirectory;
}

export function createProviderEnvironment(now: Date): ProviderEnvironment {
  return {
    homeDirectory: resolveHomeDirectory(process.env.HOME, homedir()),
    now,
    fetchUrl: fetchProviderUrlWithBun,
  };
}

export async function fetchAllUsages(
  providers: readonly ProviderId[],
  environment: ProviderEnvironment,
): Promise<readonly ProviderUsage[]> {
  const requestedProviders = PROVIDER_ORDER.filter((provider) => providers.includes(provider));
  return Promise.all(requestedProviders.map((provider) => fetchUsageSafely(provider, environment)));
}

async function fetchUsageSafely(provider: ProviderId, environment: ProviderEnvironment): Promise<ProviderUsage> {
  try {
    return await FETCH_USAGE_BY_PROVIDER[provider](environment);
  } catch {
    return { status: "error", provider, message: PROVIDER_UNEXPECTED_FAILURE_MESSAGE };
  }
}

export async function readUsageSnapshot(
  providers: readonly ProviderId[],
  readNow: () => Date = () => new Date(),
): Promise<UsageSnapshot> {
  const now = readNow();
  return { usages: await fetchAllUsages(providers, createProviderEnvironment(now)), now };
}
