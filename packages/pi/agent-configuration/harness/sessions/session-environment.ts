import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

export const HERDR_ENVIRONMENT_ENABLED = "1";
export const HERDR_ENVIRONMENT_VARIABLE = "HERDR_ENV";
export const HERDR_SOCKET_PATH_VARIABLE = "HERDR_SOCKET_PATH";
export const HERDR_API_SOCKET_VARIABLE = "HERDR_API_SOCKET";
export const HERDR_BIN_PATH_VARIABLE = "HERDR_BIN_PATH";
export const PI_MANAGED_SESSION_VARIABLE = "PI_MANAGED_SESSION";
export const PI_SESSION_REGISTRY_VARIABLE = "PI_SESSION_REGISTRY";
export const XDG_STATE_HOME_VARIABLE = "XDG_STATE_HOME";
export const SESSION_STALE_MS = 15_000;
export const RESERVATION_STALE_MS = 60_000;
export const SESSION_IDENTITY_PATTERN = /^[a-f0-9-]{36}$/;
export const ABSOLUTE_PATH_PATTERN = /^\//;
export const PROJECT_NAME_PATTERN = /^[a-z][a-z0-9_-]{0,19}$/;
export const PROJECT_NAME_MAX_LENGTH = 20;
export const NO_GIT_BRANCH = "no git";
const BOOT_ID_PATH = "/proc/sys/kernel/random/boot_id";
const STAT_FIELD_INDEX = 19;
export const usedSessionIdentities: Set<string> = new Set<string>();

export function isSessionIdentity(identity: string): boolean {
  return SESSION_IDENTITY_PATTERN.test(identity);
}

export async function processStartIdentity(pid: number): Promise<string> {
  const statContents = await readFile(`/proc/${pid}/stat`, "utf8");
  const start = statContents.slice(statContents.lastIndexOf(")") + 2).split(" ")[STAT_FIELD_INDEX];
  const boot = (await readFile(BOOT_ID_PATH, "utf8")).trim();
  if (!start || !boot) throw new Error("Cannot identify process");
  return `${boot}:${start}`;
}

export async function processSessionIdentity(scope: string, pid: number): Promise<string> {
  const start = await processStartIdentity(pid);
  const hash = createHash("sha256").update(`${scope}:${pid}:${start}`).digest("hex");
  return [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join("-");
}

export function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}
