import { DIM_SGR, paintText } from "../cards/card-text.ts";
import { renderUsageCards } from "../cards/usage-cards.ts";
import type { ProviderUsage } from "../providers/provider-usage.ts";
import type { ReadUsageSnapshot } from "../providers/usage-snapshot.ts";
import { type KeyInput, listenForQuit, type SignalSource } from "../terminal/quit-listener.ts";
import { readTerminalSettings, showSpinnerWhileWaiting, type TerminalStream } from "../terminal/terminal-output.ts";
import { WATCH_FAILED_FOOTER_TEXT, WATCH_FOOTER_TEXT, watchUsage } from "../terminal/watch-usage.ts";
import { buildHelpText, HELP_FLAG, parseCommandArguments, type UsageCommand, WATCH_FLAG } from "./command-arguments.ts";
import { buildUsageJson } from "./usage-json.ts";

export const WATCH_REQUIRES_TERMINAL_MESSAGE = `${WATCH_FLAG} needs an interactive terminal for input and output.`;

const SUCCESS_EXIT_CODE = 0;
const USAGE_FAILURE_EXIT_CODE = 1;
const INVALID_COMMAND_EXIT_CODE = 2;

interface RunAgentsInput {
  readonly argv: readonly string[];
  readonly environment: typeof process.env;
  readonly stdin: KeyInput;
  readonly stdout: TerminalStream;
  readonly stderr: TerminalStream;
  readonly signals: SignalSource;
  readonly wait: (milliseconds: number) => Promise<void>;
  readonly readUsageSnapshot: ReadUsageSnapshot;
}

export async function runAgents(input: RunAgentsInput): Promise<number> {
  const command = parseCommandArguments(input.argv);
  switch (command.command) {
    case "help":
      input.stdout.write(`${buildHelpText()}\n`);
      return SUCCESS_EXIT_CODE;
    case "invalid":
      return reportInvalidCommand(input.stderr, command.message);
    case "usage":
      return runUsageCommand(command, input);
    default:
      return command satisfies never;
  }
}

function reportInvalidCommand(stderr: TerminalStream, message: string): number {
  stderr.write(`${message}\nRun agents ${HELP_FLAG}.\n`);
  return INVALID_COMMAND_EXIT_CODE;
}

async function runUsageCommand(command: UsageCommand, input: RunAgentsInput): Promise<number> {
  if (!command.watch) return printUsageOnce(command, input);
  const isInteractiveTerminal = input.stdout.isTTY && input.stdin.isTTY;
  if (!isInteractiveTerminal) return reportInvalidCommand(input.stderr, WATCH_REQUIRES_TERMINAL_MESSAGE);
  await printUsageUntilQuit(command, input);
  return SUCCESS_EXIT_CODE;
}

async function printUsageOnce(command: UsageCommand, input: RunAgentsInput): Promise<number> {
  const snapshotRead = input.readUsageSnapshot(command.providers);
  if (command.output === "json") {
    const { usages } = await snapshotRead;
    input.stdout.write(`${buildUsageJson(usages)}\n`);
    return decideExitCode(usages);
  }
  const snapshot = await showSpinnerWhileWaiting(snapshotRead, input.stderr);
  const settings = readTerminalSettings(input.environment, input.stdout);
  input.stdout.write(`${renderUsageCards({ ...snapshot, ...settings })}\n`);
  return decideExitCode(snapshot.usages);
}

async function printUsageUntilQuit(command: UsageCommand, input: RunAgentsInput): Promise<void> {
  const quitListener = listenForQuit(input.stdin, input.signals);
  const { colorEnabled } = readTerminalSettings(input.environment, input.stdout);
  try {
    await watchUsage({
      loadCards: async () => {
        const snapshot = await input.readUsageSnapshot(command.providers);
        return renderUsageCards({ ...snapshot, ...readTerminalSettings(input.environment, input.stdout) });
      },
      stdout: input.stdout,
      stderr: input.stderr,
      wait: input.wait,
      quitRequested: quitListener.quitRequested,
      footerLine: paintText({ text: WATCH_FOOTER_TEXT, sgr: DIM_SGR, colorEnabled }),
      failedFooterLine: paintText({ text: WATCH_FAILED_FOOTER_TEXT, sgr: DIM_SGR, colorEnabled }),
    });
  } finally {
    quitListener.dispose();
  }
}

export function decideExitCode(usages: readonly ProviderUsage[]): number {
  const hasUsableProvider = usages.some((usage) => usage.status === "ok");
  const everyProviderFailed = usages.length > 0 && !hasUsableProvider;
  return everyProviderFailed ? USAGE_FAILURE_EXIT_CODE : SUCCESS_EXIT_CODE;
}
