import { afterAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { paneIdentity } from "../herdr/herdr-panes.ts";
import { createRegistryIn } from "../herdr/herdr-sessions.test-double.ts";
import { processStartIdentity } from "../session-environment.ts";
import { ageReservation, createLiveSession } from "./live-session.test-double.ts";
import { canonicalDirectory } from "./registry-directory.ts";
import { type LiveSession, parseSessionRow, sessionStatus } from "./session-row.ts";

const temporary = await mkdtemp(join(tmpdir(), "pi-sessions-test-"));
const processStart = await processStartIdentity(process.pid);
const canonicalRoot = await mkdtemp(join(tmpdir(), "pi-canonical-test-"));

function temporarySession(overrides: Partial<LiveSession> = {}): LiveSession {
  return {
    identity: randomUUID(),
    pid: process.pid,
    processStart,
    updatedAt: Date.now(),
    cwd: temporary,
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

describe("parseSessionRow", () => {
  test("invalid registry records cannot become focus targets", () => {
    expect(parseSessionRow({ ...createLiveSession(), pane: "--current" }).valid).toBe(false);
    expect(parseSessionRow({ ...createLiveSession(), pid: -1 }).valid).toBe(false);
    expect(
      parseSessionRow({
        ...createLiveSession(),
        context: { usageState: "measured", tokens: 1, percent: "20", contextWindow: 10 },
      }).valid,
    ).toBe(false);
    expect(parseSessionRow({ ...createLiveSession(), cleanupSafe: undefined }).valid).toBe(false);
    expect(() => paneIdentity({ pane_id: "--current" })).toThrow();
  });
});

describe("sessionStatus", () => {
  test("working takes priority over an editor draft", () => {
    expect(sessionStatus(true, "draft")).toBe("working");
    expect(sessionStatus(false, " ")).toBe("draft");
    expect(sessionStatus(false, "")).toBe("idle");
  });
});

afterAll(() => rm(temporary, { recursive: true, force: true }));

describe("createSessionRegistry", () => {
  test("history-ever survives removing the live record", async () => {
    const store = createRegistryIn(temporary);
    const row = temporarySession({ historyEver: true });
    await store.publish(row);
    await store.remove(row.identity, false);
    expect(await store.hasHistory(row.identity)).toBe(true);
    expect(await store.hasHistory(randomUUID())).toBe(false);
  });

  test("instance names are numbered, stable across reloads, and reserved before startup", async () => {
    const store = createRegistryIn(temporary);
    const first = randomUUID();
    expect(await store.instanceName("/tmp/sample-project", first)).toBe("sample-project-pi-1");
    expect(await store.instanceName("/tmp/sample-project", first)).toBe("sample-project-pi-1");
    const names = await Promise.all(
      Array.from({ length: 5 }, () => store.instanceName("/tmp/sample-project", randomUUID())),
    );
    expect(new Set(names).size).toBe(5);
    expect(names.sort()).toEqual([2, 3, 4, 5, 6].map((number) => `sample-project-pi-${number}`));
    expect(await store.instanceName("/other/sample-project", randomUUID())).toBe("sample-project-pi-7");
    expect(await store.instanceName("/tmp/123 Unusual!", randomUUID())).toBe("project-123-unusual--pi-1");
    const long = await store.instanceName(`/tmp/${"a".repeat(100)}`, randomUUID());
    expect(long.length).toBeLessThanOrEqual(32);
    expect(long).toMatch(/^[a-z][a-z0-9_-]*-pi-1$/);
  });

  test("closed sessions release numbers and surviving sessions compact to one and two", async () => {
    const store = createRegistryIn(temporary);
    const cwd = "/tmp/sample-project";
    const rows: LiveSession[] = [];
    for (let index = 0; index < 5; index++) {
      const row = temporarySession({ cwd });
      row.name = await store.instanceName(cwd, row.identity);
      await store.publish(row);
      rows.push(row);
    }
    for (const row of rows.slice(0, 3)) await store.remove(row.identity, false);
    const fourth = rows.at(3);
    const fifth = rows.at(4);
    if (fourth === undefined) throw new Error("Expected five published sessions");
    if (fifth === undefined) throw new Error("Expected five published sessions");
    expect(await store.instanceName(cwd, fourth.identity)).toBe("sample-project-pi-1");
    expect(await store.instanceName(cwd, fifth.identity)).toBe("sample-project-pi-2");
    expect(await store.instanceName(cwd, randomUUID())).toBe("sample-project-pi-3");
  });

  test("old permanent reservations and stale startup reservations do not consume numbers", async () => {
    const store = createRegistryIn(temporary);
    const token = randomUUID();
    await store.instanceName("/tmp/sample-project", token);
    await ageReservation(store.directory, token);
    await mkdir(join(store.directory, "sample-project-pi-1.instance"));
    await writeFile(join(store.directory, `${randomUUID()}.name`), "sample-project-pi-1");
    expect(await store.instanceName("/tmp/sample-project", randomUUID())).toBe("sample-project-pi-1");
  });

  test("existing live records with historical numbers migrate to a dense sequence", async () => {
    const store = createRegistryIn(temporary);
    const first = temporarySession({ cwd: "/tmp/sample-project", name: "sample-project-pi-4" });
    const second = temporarySession({ cwd: first.cwd, name: "sample-project-pi-5" });
    await store.publish(first);
    await store.publish(second);
    expect(await store.instanceName(first.cwd, first.identity)).toBe("sample-project-pi-1");
    expect(await store.instanceName(second.cwd, second.identity)).toBe("sample-project-pi-2");
  });

  test("a session whose process ended releases its name reservation", async () => {
    const store = createRegistryIn(temporary);
    const row = temporarySession({ cwd: "/tmp/sample-project", processStart: "previous-process" });
    row.name = await store.instanceName(row.cwd, row.identity);
    await store.publish(row);
    expect(await store.instanceName(row.cwd, randomUUID())).toBe("sample-project-pi-1");
  });

  test("registry publishes private atomic records, preserves project paths and removes rows of ended processes", async () => {
    const store = createRegistryIn(temporary);
    const live = temporarySession();
    const ended = temporarySession({ processStart: "previous-process" });
    await store.publish(live);
    await store.publish(ended);
    expect((await stat(store.directory)).mode & 0o777).toBe(0o700);
    expect((await stat(join(store.directory, `${live.identity}.json`))).mode & 0o777).toBe(0o600);
    expect(await store.list()).toEqual([expect.objectContaining(live)]);
    await expect(readFile(join(store.directory, `${ended.identity}.json`))).rejects.toThrow();
    await store.remove(live.identity, false);
    expect(await store.projects()).toEqual([temporary]);
  });

  test("registry rejects reused PID process identities", async () => {
    const store = createRegistryIn(temporary);
    await store.publish(temporarySession({ processStart: "old-boot:old-start" }));
    expect(await store.list()).toEqual([]);
  });
});

afterAll(() => rm(canonicalRoot, { recursive: true, force: true }));

describe("canonicalDirectory", () => {
  test("canonical project paths resolve links and reject files and missing directories", async () => {
    const link = join(canonicalRoot, "project-link");
    await symlink(canonicalRoot, link);
    expect(await canonicalDirectory(link, canonicalRoot)).toBe(canonicalRoot);
    const file = join(canonicalRoot, "file");
    await writeFile(file, "data");
    await expect(canonicalDirectory(file, canonicalRoot)).rejects.toThrow();
    await expect(canonicalDirectory("missing", canonicalRoot)).rejects.toThrow();
  });
});
