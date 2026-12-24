import { createHash } from "node:crypto";
import { rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  hasSessionHistory,
  LIVE_SESSION_SUFFIX,
  listProjectDirectories,
  markSessionUsed,
  PRIVATE_FILE_MODE,
  PROJECT_MARKER_SUFFIX,
  prepareRegistryDirectory,
  TEMPORARY_FILE_SUFFIX,
} from "./registry-directory.ts";
import { reserveSessionName } from "./session-name.ts";
import { type LiveSession, listLiveSessions, removeSessionRow } from "./session-row.ts";

export interface SessionRegistry {
  readonly directory: string;
  readonly publish: (row: LiveSession) => Promise<void>;
  readonly instanceName: (cwd: string, identity: string) => Promise<string>;
  readonly markUsed: (identity: string) => Promise<void>;
  readonly hasHistory: (identity: string) => Promise<boolean>;
  readonly remove: (identity: string, preserveName: boolean) => Promise<void>;
  readonly list: () => Promise<readonly LiveSession[]>;
  readonly projects: () => Promise<readonly string[]>;
}

async function publishSessionRow(directory: string, row: LiveSession): Promise<void> {
  await prepareRegistryDirectory(directory);
  const target = join(directory, `${row.identity}${LIVE_SESSION_SUFFIX}`);
  await writeFile(`${target}${TEMPORARY_FILE_SUFFIX}`, JSON.stringify(row), { mode: PRIVATE_FILE_MODE });
  await rename(`${target}${TEMPORARY_FILE_SUFFIX}`, target);
  if (row.historyEver) await markSessionUsed(directory, row.identity);
  const projectKey = createHash("sha256").update(row.cwd).digest("hex");
  await writeFile(join(directory, `${projectKey}${PROJECT_MARKER_SUFFIX}`), row.cwd, { mode: PRIVATE_FILE_MODE });
}

export function createSessionRegistry(directory: string): SessionRegistry {
  return {
    directory,
    publish: (row) => publishSessionRow(directory, row),
    instanceName: (cwd, identity) => reserveSessionName(directory, cwd, identity),
    markUsed: (identity) => markSessionUsed(directory, identity),
    hasHistory: (identity) => hasSessionHistory(directory, identity),
    remove: (identity, preserveName) => removeSessionRow(directory, identity, preserveName),
    list: () => listLiveSessions(directory, Date.now()),
    projects: () => listProjectDirectories(directory),
  };
}
