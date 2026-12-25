import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { access, chmod, mkdir, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { homedir, uptime } from "node:os";
import { basename, join, resolve } from "node:path";
import { expandHome } from "../../tools/tool-paths.ts";
import { hasErrorCode, MISSING_FILE_CODE } from "../../values/error-codes.ts";
import { MILLISECONDS_PER_SECOND } from "../../values/format-measures.ts";
import { isSessionIdentity, PI_SESSION_REGISTRY_VARIABLE, XDG_STATE_HOME_VARIABLE } from "../session-environment.ts";

const REGISTRY_KEY_LENGTH = 24;
export const PRIVATE_DIRECTORY_MODE = 0o700;
export const PRIVATE_FILE_MODE = 0o600;
export const NAME_LOCK_DIRECTORY = "names.lock";
export const NAME_LOCK_TIMEOUT_MS = 5000;
export const NAME_LOCK_RETRY_MS = 10;
export const INVALID_SESSION_IDENTITY_MESSAGE = "Invalid session identity";
export const LIVE_SESSION_FILE_PATTERN = /^[a-f0-9-]{36}\.json$/;
export const RESERVATION_FILE_PATTERN = /^[a-f0-9-]{36}\.reservation$/;
const PROJECT_MARKER_FILE_PATTERN = /^[a-f0-9]{64}\.project$/;
export const PROJECT_FALLBACK_PREFIX = "project-";
export const LIVE_SESSION_SUFFIX = ".json";
export const RESERVATION_SUFFIX = ".reservation";
const HISTORY_SUFFIX = ".history";
const HISTORY_FILE_PATTERN = /^[a-f0-9-]{36}\.history$/;
export const PROJECT_MARKER_SUFFIX = ".project";
export const TEMPORARY_FILE_SUFFIX = ".tmp";

export async function canonicalDirectory(path: string, cwd: string): Promise<string> {
  const canonical = await realpath(resolve(cwd, expandHome(path)));
  if (!(await stat(canonical)).isDirectory()) throw new Error("Select a directory, not a file");
  await access(canonical, constants.R_OK | constants.X_OK);
  return canonical;
}

export async function prepareRegistryDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
  await chmod(directory, PRIVATE_DIRECTORY_MODE);
}

export async function listProjectDirectories(directory: string): Promise<string[]> {
  await prepareRegistryDirectory(directory);
  const paths = new Set<string>();
  for (const file of await readdir(directory)) {
    if (!PROJECT_MARKER_FILE_PATTERN.test(file)) continue;
    try {
      paths.add(await canonicalDirectory(await readFile(join(directory, file), "utf8"), "/"));
    } catch {}
  }
  return [...paths].sort();
}

function registryDirectory(scope: string): string {
  const key = createHash("sha256").update(scope).digest("hex").slice(0, REGISTRY_KEY_LENGTH);
  return join(process.env[XDG_STATE_HOME_VARIABLE] || join(homedir(), ".local", "state"), "pi", "sessions", key);
}

export function resolveSessionRegistryDirectory(socket: string): string {
  const scopedDirectory = registryDirectory(socket);
  const override = process.env[PI_SESSION_REGISTRY_VARIABLE];
  if (!override) return scopedDirectory;
  return basename(override) === basename(scopedDirectory) ? override : join(override, basename(scopedDirectory));
}

export async function hasSessionHistory(directory: string, identity: string): Promise<boolean> {
  if (!isSessionIdentity(identity)) return true;
  try {
    await stat(join(directory, `${identity}${HISTORY_SUFFIX}`));
    return true;
  } catch (error) {
    return !hasErrorCode(error, MISSING_FILE_CODE);
  }
}

export async function markSessionUsed(directory: string, identity: string): Promise<void> {
  if (!isSessionIdentity(identity)) throw new Error(INVALID_SESSION_IDENTITY_MESSAGE);
  await prepareRegistryDirectory(directory);
  await writeFile(join(directory, `${identity}${HISTORY_SUFFIX}`), "used", { mode: PRIVATE_FILE_MODE });
}

export async function pruneSessionHistory(directory: string): Promise<void> {
  await prepareRegistryDirectory(directory);
  const bootedAt = Date.now() - uptime() * MILLISECONDS_PER_SECOND;
  for (const file of await readdir(directory)) {
    if (!HISTORY_FILE_PATTERN.test(file)) continue;
    const path = join(directory, file);
    try {
      if ((await stat(path)).mtimeMs < bootedAt) await rm(path, { force: true });
    } catch (error) {
      if (!hasErrorCode(error, MISSING_FILE_CODE)) throw error;
    }
  }
}
