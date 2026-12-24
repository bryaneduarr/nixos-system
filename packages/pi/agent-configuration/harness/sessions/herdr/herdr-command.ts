import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isObjectRecord, readObjectValue } from "../../values/value-state.ts";
import {
  HERDR_API_SOCKET_VARIABLE,
  HERDR_BIN_PATH_VARIABLE,
  HERDR_SOCKET_PATH_VARIABLE,
} from "../session-environment.ts";

const WORKER_COMMAND_TIMEOUT_MS = 5000;
export const WORKER_POLL_INTERVAL_MS = 500;
export const PROCESS_EXIT_POLL_ATTEMPTS = 120;
export const PANE_CLOSE_POLL_ATTEMPTS = 20;
const execute = promisify(execFile);
const DEFAULT_HERDR_ERROR_MESSAGE = "Herdr command failed";
const FAILURE_OUTPUT_KEYS = ["stdout", "stderr"] as const;
const HERDR_PANE = "pane";
const HERDR_TAB = "tab";
const HERDR_AGENT = "agent";
const HERDR_NOTIFICATION = "notification";
const HERDR_REPORT_AGENT = "report-agent";
const HERDR_REPORT_AGENT_SESSION = "report-agent-session";
const HERDR_RELEASE_AGENT = "release-agent";

const SILENT_HERDR_COMMANDS: ReadonlySet<string> = new Set([
  HERDR_REPORT_AGENT,
  HERDR_REPORT_AGENT_SESSION,
  HERDR_RELEASE_AGENT,
]);

export const HERDR_PANE_CURRENT: readonly string[] = [HERDR_PANE, "current", "--current"];
export const HERDR_PANE_GET: readonly string[] = [HERDR_PANE, "get"];
export const HERDR_TAB_GET: readonly string[] = [HERDR_TAB, "get"];
export const HERDR_PANE_PROCESS_INFO: readonly string[] = [HERDR_PANE, "process-info", "--pane"];
export const HERDR_PANE_LAYOUT: readonly string[] = [HERDR_PANE, "layout", "--pane"];
export const HERDR_PANE_SPLIT: readonly string[] = [HERDR_PANE, "split", "--pane"];
export const HERDR_PANE_RENAME: readonly string[] = [HERDR_PANE, "rename"];
export const HERDR_PANE_CLOSE: readonly string[] = [HERDR_PANE, "close"];
export const HERDR_PANE_RELEASE_AGENT: readonly string[] = [HERDR_PANE, HERDR_RELEASE_AGENT];
export const HERDR_PANE_REPORT_AGENT: readonly string[] = [HERDR_PANE, HERDR_REPORT_AGENT];
export const HERDR_PANE_REPORT_AGENT_SESSION: readonly string[] = [HERDR_PANE, HERDR_REPORT_AGENT_SESSION];
export const HERDR_AGENT_RENAME: readonly string[] = [HERDR_AGENT, "rename"];
export const HERDR_AGENT_START: readonly string[] = [HERDR_AGENT, "start"];
export const HERDR_AGENT_FOCUS: readonly string[] = [HERDR_AGENT, "focus"];
export const HERDR_NOTIFICATION_SHOW: readonly string[] = [HERDR_NOTIFICATION, "show"];
export const HERDR_SOURCE_FLAG = "--source";
export const HERDR_AGENT_FLAG = "--agent";
export const HERDR_SEQUENCE_FLAG = "--seq";
export const HERDR_STATE_FLAG = "--state";
export const HERDR_BODY_FLAG = "--body";
export const HERDR_SOUND_FLAG = "--sound";
export const HERDR_DIRECTION_FLAG = "--direction";
export const HERDR_CWD_FLAG = "--cwd";
export const HERDR_ENV_FLAG = "--env";
export const HERDR_NO_FOCUS_FLAG = "--no-focus";
export const HERDR_KIND_FLAG = "--kind";
export const HERDR_PANE_FLAG = "--pane";
export const HERDR_TIMEOUT_FLAG = "--timeout";
export const HERDR_SESSION_PATH_FLAG = "--agent-session-path";
export const HERDR_SESSION_ID_FLAG = "--agent-session-id";
const DEFAULT_HERDR_BINARY = "herdr";
export const SESSION_REGISTRATION_TIMEOUT_MS = 10_000;
export const SESSION_REGISTRATION_POLL_MS = 200;
export const AGENT_START_TIMEOUT_MS = 30_000;
export const COMPLETION_NOTIFICATION_TITLE = "Pi finished";
export const COMPLETION_NOTIFICATION_SOUND = "done";
export const PANE_MIN_SPLIT_RATIO = 2;
export const PI_AGENT_NAME = "pi";
export const PI_HARNESS_SOURCE = "pi:harness";
const HERDR_COMMAND_TIMEOUT_MS = 45_000;
const HERDR_MAX_BUFFER_BYTES = 2 * 1024 * 1024;
export const AGENT_LAUNCH_PENDING_CODE = "agent_launch_pending";
export const PANE_ID_PATTERN = /^w\d+:p[0-9A-Za-z]+$/;
export const TAB_ID_PATTERN = /^w\d+:t[0-9A-Za-z]+$/;
export const WORKSPACE_ID_PATTERN = /^w\d+$/;

export type HerdrCommand = (args: readonly string[]) => Promise<Record<string, unknown>>;

function resolveHerdrBinary(env: NodeJS.ProcessEnv): string {
  return env[HERDR_BIN_PATH_VARIABLE] || DEFAULT_HERDR_BINARY;
}

export function socketEnvironment(socket: string): NodeJS.ProcessEnv {
  return { ...process.env, [HERDR_SOCKET_PATH_VARIABLE]: socket, [HERDR_API_SOCKET_VARIABLE]: socket };
}

export function createWorkerHerdrCommand(socket: string): HerdrCommand {
  return async (args) => {
    const { stdout } = await execute(resolveHerdrBinary(process.env), args, {
      timeout: WORKER_COMMAND_TIMEOUT_MS,
      env: socketEnvironment(socket),
    });
    const response = readObjectValue(JSON.parse(stdout));
    if (response.error) throw new Error("Herdr cleanup failed");
    return readObjectValue(response.result);
  };
}

function herdrError(candidate: unknown): Error {
  const error = readObjectValue(candidate);
  const message = typeof error.message === "string" ? error.message : DEFAULT_HERDR_ERROR_MESSAGE;
  return Object.assign(new Error(message), { code: error.code });
}

function throwStructuredHerdrError(failure: unknown): void {
  for (const key of FAILURE_OUTPUT_KEYS) {
    const output = isObjectRecord(failure) ? failure[key] : undefined;
    if (typeof output !== "string" || output === "") continue;
    let response: Record<string, unknown>;
    try {
      response = readObjectValue(JSON.parse(output));
    } catch {
      continue;
    }
    if (response.error) throw herdrError(response.error);
  }
}

function isSilentCommand(args: readonly string[]): boolean {
  const subcommand = args[1];
  return args[0] === HERDR_PANE && subcommand !== undefined && SILENT_HERDR_COMMANDS.has(subcommand);
}

export async function executeHerdr(args: readonly string[], env: NodeJS.ProcessEnv): Promise<Record<string, unknown>> {
  const binary = resolveHerdrBinary(env);
  let stdout: string;
  try {
    ({ stdout } = await execute(binary, args, {
      timeout: HERDR_COMMAND_TIMEOUT_MS,
      maxBuffer: HERDR_MAX_BUFFER_BYTES,
      env,
    }));
  } catch (error) {
    throwStructuredHerdrError(error);
    throw error;
  }
  if (!stdout.trim() && isSilentCommand(args)) return {};
  const response = readObjectValue(JSON.parse(stdout));
  if (response.error) throw herdrError(response.error);
  return readObjectValue(response.result);
}

export function scopedHerdr(socket: string): HerdrCommand {
  const env = socketEnvironment(socket);
  return (args) => executeHerdr(args, env);
}
