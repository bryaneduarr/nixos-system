import { z } from "zod";
import { PROVIDER_ORDER, type ProviderId } from "../providers/provider-usage.ts";
import { QUIT_KEY } from "../terminal/quit-listener.ts";
import { REFRESH_SECONDS } from "../terminal/watch-usage.ts";

export const HELP_FLAG = "--help";
export const SHORT_HELP_FLAG = "-h";
export const USAGE_FLAG = "--usage";
export const JSON_FLAG = "--json";
export const WATCH_FLAG = "--watch";
export const PROVIDER_FLAG = "--provider";
export const JSON_WITH_WATCH_MESSAGE = `${JSON_FLAG} cannot be combined with ${WATCH_FLAG}.`;

const PROVIDER_FLAG_PREFIX = `${PROVIDER_FLAG}=`;
const PROVIDER_NAMES_TEXT = PROVIDER_ORDER.join(", ");
const EXAMPLE_PROVIDERS = PROVIDER_ORDER.join(",");
const OPTION_COLUMN_WIDTH = 22;

const providerNameSchema = z.enum(PROVIDER_ORDER);

export interface UsageCommand {
  readonly command: "usage";
  readonly output: "cards" | "json";
  readonly watch: boolean;
  readonly providers: readonly ProviderId[];
}

interface InvalidCommand {
  readonly command: "invalid";
  readonly message: string;
}

type CommandArguments = { readonly command: "help" } | UsageCommand | InvalidCommand;

type ProviderSelection =
  | { readonly state: "all" }
  | { readonly state: "listed"; readonly providers: readonly ProviderId[] };

interface CommandOptions {
  readonly command: "options";
  readonly help: boolean;
  readonly usage: boolean;
  readonly json: boolean;
  readonly watch: boolean;
  readonly providers: ProviderSelection;
  readonly usageOnlyFlags: readonly string[];
}

const NO_COMMAND_OPTIONS: CommandOptions = {
  command: "options",
  help: false,
  usage: false,
  json: false,
  watch: false,
  providers: { state: "all" },
  usageOnlyFlags: [],
};

function reject(message: string): InvalidCommand {
  return { command: "invalid", message };
}

function addUsageOnlyFlag(options: CommandOptions, flag: string): CommandOptions {
  return { ...options, usageOnlyFlags: [...options.usageOnlyFlags, flag] };
}

function readProviderList(
  rawList: string,
  tokens: readonly string[],
  options: CommandOptions,
): CommandOptions | InvalidCommand {
  if (options.providers.state === "listed") {
    return reject(`${PROVIDER_FLAG} can be given only once; separate names with commas.`);
  }
  if (rawList === "") return reject(`${PROVIDER_FLAG} requires at least one provider name.`);
  const requestedProviders = new Set<ProviderId>();
  for (const name of rawList.split(",")) {
    const parsedName = providerNameSchema.safeParse(name);
    if (!parsedName.success) return reject(`Unknown provider "${name}". Valid providers: ${PROVIDER_NAMES_TEXT}.`);
    requestedProviders.add(parsedName.data);
  }
  const providers = PROVIDER_ORDER.filter((provider) => requestedProviders.has(provider));
  return readOptions(
    tokens,
    addUsageOnlyFlag({ ...options, providers: { state: "listed", providers } }, PROVIDER_FLAG),
  );
}

function readProviderFlag(tokens: readonly string[], options: CommandOptions): CommandOptions | InvalidCommand {
  const [rawList, ...remainingTokens] = tokens;
  const isValueMissing = rawList === undefined || rawList.startsWith("--");
  if (isValueMissing) {
    return reject(`${PROVIDER_FLAG} requires a value, such as ${PROVIDER_FLAG} ${EXAMPLE_PROVIDERS}.`);
  }
  return readProviderList(rawList, remainingTokens, options);
}

function readOptions(tokens: readonly string[], options: CommandOptions): CommandOptions | InvalidCommand {
  const [token, ...remainingTokens] = tokens;
  if (token === undefined) return options;
  if (token === HELP_FLAG || token === SHORT_HELP_FLAG) return readOptions(remainingTokens, { ...options, help: true });
  if (token === USAGE_FLAG) return readOptions(remainingTokens, { ...options, usage: true });
  if (token === JSON_FLAG) {
    return readOptions(remainingTokens, addUsageOnlyFlag({ ...options, json: true }, JSON_FLAG));
  }
  if (token === WATCH_FLAG) {
    return readOptions(remainingTokens, addUsageOnlyFlag({ ...options, watch: true }, WATCH_FLAG));
  }
  if (token === PROVIDER_FLAG) return readProviderFlag(remainingTokens, options);
  if (token.startsWith(PROVIDER_FLAG_PREFIX)) {
    return readProviderList(token.slice(PROVIDER_FLAG_PREFIX.length), remainingTokens, options);
  }
  return reject(`Unknown argument "${token}". Run agents ${HELP_FLAG} to list options.`);
}

export function parseCommandArguments(argv: readonly string[]): CommandArguments {
  const options = readOptions(argv, NO_COMMAND_OPTIONS);
  if (options.command === "invalid") return options;
  if (options.help) return { command: "help" };
  if (options.json && options.watch) return reject(JSON_WITH_WATCH_MESSAGE);
  if (!options.usage) {
    const usageOnlyFlags = [...new Set(options.usageOnlyFlags)];
    if (usageOnlyFlags.length === 0) return { command: "help" };
    return reject(`${usageOnlyFlags.join(", ")} can only be used with ${USAGE_FLAG}.`);
  }
  return {
    command: "usage",
    output: options.json ? "json" : "cards",
    watch: options.watch,
    providers: options.providers.state === "listed" ? options.providers.providers : PROVIDER_ORDER,
  };
}

function formatOptionLine(label: string, description: string): string {
  return `  ${label.padEnd(OPTION_COLUMN_WIDTH)}${description}`;
}

export function buildHelpText(): string {
  return [
    `Usage: agents ${USAGE_FLAG} [${JSON_FLAG} | ${WATCH_FLAG}] [${PROVIDER_FLAG} <names>]`,
    "",
    "Options:",
    formatOptionLine(USAGE_FLAG, "Show usage limits for the selected providers."),
    formatOptionLine(JSON_FLAG, `Print usage as JSON. Cannot be combined with ${WATCH_FLAG}.`),
    formatOptionLine(
      WATCH_FLAG,
      `Refresh usage every ${REFRESH_SECONDS} seconds. Press ${QUIT_KEY} or Ctrl-C to quit.`,
    ),
    formatOptionLine(`${PROVIDER_FLAG} <names>`, `Comma-separated providers to show, such as ${EXAMPLE_PROVIDERS}.`),
    formatOptionLine(`${HELP_FLAG}, ${SHORT_HELP_FLAG}`, "Show this help."),
    "",
    `Providers: ${PROVIDER_NAMES_TEXT}`,
    "",
    "Example:",
    `  agents ${USAGE_FLAG} ${PROVIDER_FLAG} ${EXAMPLE_PROVIDERS}`,
  ].join("\n");
}
