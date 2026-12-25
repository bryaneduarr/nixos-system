import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Value } from "typebox/value";
import { processStartIdentity } from "../session-environment.ts";
import { NameReservationSchema } from "./session-name.ts";
import type { LiveSession } from "./session-row.ts";

const CURRENT_PROCESS_START = await processStartIdentity(process.pid);

export function createLiveSession(overrides: Partial<LiveSession> = {}): LiveSession {
  return {
    identity: randomUUID(),
    pid: process.pid,
    processStart: CURRENT_PROCESS_START,
    updatedAt: Date.now(),
    cwd: "/tmp/sample-project",
    pane: "w2:p3",
    tab: "w2:t2",
    workspace: "w2",
    sessionId: "session-a",
    name: "test",
    branch: "main",
    context: { usageState: "unavailable" },
    status: "idle",
    owned: false,
    historyEver: false,
    cleanupSafe: false,
    ...overrides,
  };
}

export async function ageReservation(directory: string, identity: string): Promise<void> {
  const path = join(directory, `${identity}.reservation`);
  const reservation: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!Value.Check(NameReservationSchema, reservation)) throw new Error("Reservation fixture is invalid");
  await writeFile(path, JSON.stringify({ ...reservation, updatedAt: Date.now() - 120_000 }));
}
