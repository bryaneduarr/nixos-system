import { z } from "zod";
import { buildUsageWindow, type ProviderUsage, resetsAtSchema } from "./provider-usage.ts";
import {
  type ProviderEnvironment,
  type ProviderLogin,
  requestProviderUsage,
  type UsageProvider,
} from "./request-provider-usage.ts";

export const OPENCODE_AUTH_RELATIVE_PATH = ".pi/agent/auth.json";
export const OPENCODE_USAGE_URL = "https://opencode.ai/zen/go/v1/usage";
export const OPENCODE_SIGN_IN_MESSAGE = "No OpenCode Go key found. Save one in Pi with /login.";
export const OPENCODE_LOGIN_EXPIRED_MESSAGE =
  "The OpenCode Go key was rejected. Create a new key in OpenCode Console and save it in Pi.";
export const OPENCODE_AUTH_UNREADABLE_MESSAGE =
  "OpenCode Go key could not be read from Pi's auth file. Save the key again in Pi with /login.";
const AUTH_ENTRY_NAME = "opencode-go";
const LABEL_BY_WINDOW_NAME: ReadonlyMap<string, string> = new Map([
  ["rolling", "5-hour"],
  ["weekly", "Weekly"],
  ["monthly", "Monthly"],
]);

const authFileSchema = z.object({
  [AUTH_ENTRY_NAME]: z.object({ type: z.literal("api_key"), key: z.string().min(1) }),
});

const authWithoutKeySchema = z.looseObject({
  [AUTH_ENTRY_NAME]: z.optional(z.looseObject({ key: z.optional(z.literal("")) })),
});

const usageBodySchema = z.object({
  usage: z.record(z.string(), z.object({ percent: z.number(), resetsAt: resetsAtSchema })),
});

function classifyOpenCodeLogin(rawLogin: unknown): ProviderLogin {
  const authFile = authFileSchema.safeParse(rawLogin);
  if (!authFile.success) {
    const hasNoKey = authWithoutKeySchema.safeParse(rawLogin).success;
    return { state: hasNoKey ? "not-signed-in" : "unreadable" };
  }
  return {
    state: "signed-in",
    headers: { Authorization: `Bearer ${authFile.data[AUTH_ENTRY_NAME].key}` },
    plan: { state: "unreported" },
  };
}

const opencodeProvider: UsageProvider<z.output<typeof usageBodySchema>> = {
  id: "opencode",
  usageName: "OpenCode Go",
  loginRelativePath: OPENCODE_AUTH_RELATIVE_PATH,
  usageUrl: OPENCODE_USAGE_URL,
  signInMessage: OPENCODE_SIGN_IN_MESSAGE,
  loginExpiredMessage: OPENCODE_LOGIN_EXPIRED_MESSAGE,
  loginUnreadableMessage: OPENCODE_AUTH_UNREADABLE_MESSAGE,
  bodySchema: usageBodySchema,
  classifyLogin: classifyOpenCodeLogin,
  buildWindows: ({ usage }) =>
    Object.entries(usage).map(([windowName, { percent, resetsAt }]) =>
      buildUsageWindow(LABEL_BY_WINDOW_NAME.get(windowName) ?? windowName, percent, resetsAt),
    ),
};

export function fetchOpenCodeUsage(environment: ProviderEnvironment): Promise<ProviderUsage> {
  return requestProviderUsage(opencodeProvider, environment);
}
