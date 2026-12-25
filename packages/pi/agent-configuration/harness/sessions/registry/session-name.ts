import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { type Static, Type } from "typebox";
import { Value } from "typebox/value";
import { EXISTING_FILE_CODE, hasErrorCode } from "../../values/error-codes.ts";
import {
  HEARTBEAT_INTERVAL_MS,
  isSessionIdentity,
  PROJECT_NAME_MAX_LENGTH,
  PROJECT_NAME_PATTERN,
  processStartIdentity,
  RESERVATION_STALE_MS,
  SESSION_IDENTITY_PATTERN,
} from "../session-environment.ts";
import {
  INVALID_SESSION_IDENTITY_MESSAGE,
  NAME_LOCK_DIRECTORY,
  NAME_LOCK_RETRY_MS,
  NAME_LOCK_TIMEOUT_MS,
  PRIVATE_DIRECTORY_MODE,
  PRIVATE_FILE_MODE,
  PROJECT_FALLBACK_PREFIX,
  prepareRegistryDirectory,
  RESERVATION_FILE_PATTERN,
  RESERVATION_SUFFIX,
} from "./registry-directory.ts";
import { readRunningSessions } from "./session-row.ts";

export const NameReservationSchema = Type.Object({
  identity: Type.String({ pattern: SESSION_IDENTITY_PATTERN.source }),
  project: Type.String({ pattern: PROJECT_NAME_PATTERN.source }),
  order: Type.Integer(),
  updatedAt: Type.Number(),
  pid: Type.Integer({ minimum: 1 }),
  processStart: Type.String(),
});

type NameReservation = Static<typeof NameReservationSchema>;

async function readNameReservations(
  directory: string,
  now: number,
  runningIdentities: ReadonlySet<string>,
): Promise<NameReservation[]> {
  const reservations: NameReservation[] = [];
  for (const file of await readdir(directory)) {
    if (!RESERVATION_FILE_PATTERN.test(file)) continue;
    const path = join(directory, file);
    try {
      const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
      if (!Value.Check(NameReservationSchema, parsed) || `${parsed.identity}${RESERVATION_SUFFIX}` !== file) {
        await rm(path, { force: true });
        continue;
      }
      const isRunning = runningIdentities.has(parsed.identity);
      const isExpired = now - parsed.updatedAt > RESERVATION_STALE_MS;
      const isReusedProcess = parsed.processStart !== (await processStartIdentity(parsed.pid).catch(() => ""));
      if (!isRunning && (isExpired || isReusedProcess)) {
        await rm(path, { force: true });
        continue;
      }
      reservations.push(parsed);
    } catch {}
  }
  return reservations;
}

function deriveProjectName(cwd: string): string {
  let project = basename(cwd)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-");
  if (!/^[a-z]/.test(project)) project = `${PROJECT_FALLBACK_PREFIX}${project}`;
  return project.slice(0, PROJECT_NAME_MAX_LENGTH);
}

function isReservationCurrent(written: NameReservation, current: NameReservation): boolean {
  const isSameProcess = written.pid === current.pid && written.processStart === current.processStart;
  return isSameProcess && current.updatedAt - written.updatedAt < HEARTBEAT_INTERVAL_MS;
}

async function allocateSessionName(directory: string, cwd: string, identity: string): Promise<string> {
  const now = Date.now();
  const running = await readRunningSessions(directory);
  const reservations = await readNameReservations(directory, now, new Set(running.map((row) => row.identity)));
  let order = Math.max(now, ...reservations.map((row) => row.order));
  for (const row of running) {
    if (reservations.some((reservation) => reservation.identity === row.identity)) continue;
    const reservation: NameReservation = {
      identity: row.identity,
      project: deriveProjectName(row.cwd),
      order: ++order,
      updatedAt: now,
      pid: row.pid,
      processStart: row.processStart,
    };
    reservations.push(reservation);
    await writeFile(join(directory, `${row.identity}${RESERVATION_SUFFIX}`), JSON.stringify(reservation), {
      mode: PRIVATE_FILE_MODE,
    });
  }
  const others = reservations.filter((row) => row.identity !== identity);
  const existing = reservations.find((row) => row.identity === identity);
  const processStart = await processStartIdentity(process.pid);
  const current: NameReservation = existing
    ? { ...existing, updatedAt: now, pid: process.pid, processStart }
    : { identity, project: deriveProjectName(cwd), order: ++order, updatedAt: now, pid: process.pid, processStart };
  if (!existing || !isReservationCurrent(existing, current)) {
    await writeFile(join(directory, `${identity}${RESERVATION_SUFFIX}`), JSON.stringify(current), {
      mode: PRIVATE_FILE_MODE,
    });
  }
  const group = [...others, current].filter((row) => row.project === current.project).sort((a, b) => a.order - b.order);
  const position = group.findIndex((row) => row.identity === identity) + 1;
  return `${current.project}-pi-${position}`;
}

async function acquireNameLock(lock: string): Promise<void> {
  const deadline = Date.now() + NAME_LOCK_TIMEOUT_MS;
  while (true) {
    try {
      await mkdir(lock, { mode: PRIVATE_DIRECTORY_MODE });
      return;
    } catch (error) {
      if (!hasErrorCode(error, EXISTING_FILE_CODE)) throw error;
      const age = await stat(lock)
        .then((lockStats) => Date.now() - lockStats.mtimeMs)
        .catch(() => 0);
      if (age > RESERVATION_STALE_MS) await rm(lock, { recursive: true, force: true });
      if (Date.now() >= deadline) throw new Error("Session name allocation timed out");
      await new Promise((resolve) => setTimeout(resolve, NAME_LOCK_RETRY_MS));
    }
  }
}

export async function reserveSessionName(directory: string, cwd: string, identity: string): Promise<string> {
  if (!isSessionIdentity(identity)) throw new Error(INVALID_SESSION_IDENTITY_MESSAGE);
  await prepareRegistryDirectory(directory);
  const lock = join(directory, NAME_LOCK_DIRECTORY);
  await acquireNameLock(lock);
  try {
    return await allocateSessionName(directory, cwd, identity);
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}
