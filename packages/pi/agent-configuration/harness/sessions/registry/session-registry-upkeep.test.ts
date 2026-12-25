import { afterAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRegistryIn } from "../herdr/herdr-sessions.test-double.ts";
import { ageReservation, createLiveSession } from "./live-session.test-double.ts";

const temporary = await mkdtemp(join(tmpdir(), "pi-registry-upkeep-"));

afterAll(() => rm(temporary, { recursive: true, force: true }));

test("a suspended session leaves the list and keeps its name", async () => {
  const store = createRegistryIn(temporary);
  const suspended = createLiveSession({ cwd: "/tmp/sample-project", updatedAt: Date.now() - 120_000 });
  await store.instanceName(suspended.cwd, suspended.identity);
  await store.publish(suspended);
  await ageReservation(store.directory, suspended.identity);
  expect(await store.list()).toEqual([]);
  expect(await store.instanceName(suspended.cwd, randomUUID())).toBe("sample-project-pi-2");
  expect(await store.instanceName(suspended.cwd, suspended.identity)).toBe("sample-project-pi-1");
});

test("an unchanged session is written again only when its heartbeat is due", async () => {
  const store = createRegistryIn(temporary);
  const row = createLiveSession({ historyEver: true });
  const publishedAt = async (): Promise<unknown> =>
    Reflect.get(JSON.parse(await readFile(join(store.directory, `${row.identity}.json`), "utf8")), "updatedAt");
  await store.publish(row);
  await store.publish({ ...row, updatedAt: row.updatedAt + 1000 });
  expect(await publishedAt()).toBe(row.updatedAt);
  await store.publish({ ...row, updatedAt: row.updatedAt + 2000, status: "working" });
  expect(await publishedAt()).toBe(row.updatedAt + 2000);
  await store.publish({ ...row, updatedAt: row.updatedAt + 7000, status: "working" });
  expect(await publishedAt()).toBe(row.updatedAt + 7000);
  await store.remove(row.identity, true);
  await store.publish({ ...row, updatedAt: row.updatedAt + 7000, status: "working" });
  expect(await publishedAt()).toBe(row.updatedAt + 7000);
});

test("history from before the last boot is deleted and newer history stays", async () => {
  const store = createRegistryIn(temporary);
  const [old, recent] = [randomUUID(), randomUUID()];
  await store.markUsed(old);
  await store.markUsed(recent);
  await utimes(join(store.directory, `${old}.history`), 0, 0);
  await store.pruneHistory();
  expect(await store.hasHistory(old)).toBe(false);
  expect(await store.hasHistory(recent)).toBe(true);
});
