import { createHash } from "node:crypto";
import { rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { HEARTBEAT_INTERVAL_MS } from "../session-environment.ts";
import {
  hasSessionHistory,
  LIVE_SESSION_SUFFIX,
  listProjectDirectories,
  markSessionUsed,
  PRIVATE_FILE_MODE,
  PROJECT_MARKER_SUFFIX,
  prepareRegistryDirectory,
  pruneSessionHistory,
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
  readonly pruneHistory: () => Promise<void>;
  readonly projects: () => Promise<readonly string[]>;
}

interface RowPublisher {
  readonly publish: (row: LiveSession) => Promise<void>;
  readonly forget: (identity: string) => void;
}

async function writeSessionRow(directory: string, row: LiveSession): Promise<void> {
  const target = join(directory, `${row.identity}${LIVE_SESSION_SUFFIX}`);
  await writeFile(`${target}${TEMPORARY_FILE_SUFFIX}`, JSON.stringify(row), { mode: PRIVATE_FILE_MODE });
  await rename(`${target}${TEMPORARY_FILE_SUFFIX}`, target);
}

async function writeProjectMarker(directory: string, cwd: string): Promise<void> {
  const projectKey = createHash("sha256").update(cwd).digest("hex");
  await writeFile(join(directory, `${projectKey}${PROJECT_MARKER_SUFFIX}`), cwd, { mode: PRIVATE_FILE_MODE });
}

function hasSameContent(written: LiveSession, row: LiveSession): boolean {
  return isDeepStrictEqual({ ...written, updatedAt: row.updatedAt }, row);
}

function createRowPublisher(directory: string): RowPublisher {
  const writtenRows = new Map<string, LiveSession>();
  return {
    async publish(row) {
      const written = writtenRows.get(row.identity);
      const isHeartbeatDue = !written || row.updatedAt - written.updatedAt >= HEARTBEAT_INTERVAL_MS;
      if (!isHeartbeatDue && hasSameContent(written, row)) return;
      await prepareRegistryDirectory(directory);
      await writeSessionRow(directory, row);
      if (row.historyEver && !written?.historyEver) await markSessionUsed(directory, row.identity);
      if (written?.cwd !== row.cwd) await writeProjectMarker(directory, row.cwd);
      writtenRows.set(row.identity, { ...row });
    },
    forget(identity) {
      writtenRows.delete(identity);
    },
  };
}

export function createSessionRegistry(directory: string): SessionRegistry {
  const publisher = createRowPublisher(directory);
  return {
    directory,
    publish: publisher.publish,
    instanceName: (cwd, identity) => reserveSessionName(directory, cwd, identity),
    markUsed: (identity) => markSessionUsed(directory, identity),
    hasHistory: (identity) => hasSessionHistory(directory, identity),
    remove: (identity, preserveName) => {
      publisher.forget(identity);
      return removeSessionRow(directory, identity, preserveName);
    },
    list: () => listLiveSessions(directory, Date.now()),
    pruneHistory: () => pruneSessionHistory(directory),
    projects: () => listProjectDirectories(directory),
  };
}
