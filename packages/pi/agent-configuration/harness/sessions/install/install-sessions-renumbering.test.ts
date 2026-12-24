import { describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ValueState } from "../../values/value-state.ts";
import type { HerdrCommand } from "../herdr/herdr-command.ts";
import { createHerdrSessions } from "../herdr/herdr-sessions.ts";
import type { SessionRegistry } from "../registry/session-registry.ts";
import type { LiveSession } from "../registry/session-row.ts";
import { processStartIdentity } from "../session-environment.ts";
import {
  applyEnvironment,
  createRenumberingContext,
  ENVIRONMENT_KEYS,
  environmentFor,
  handlerNamed,
  registerFakeApi,
  restoreEnvironment,
} from "./install-sessions.test-double.ts";
import { createDefaultSessionDependencies, installSessions } from "./install-sessions.ts";

const SAMPLE_ACTIVE_SESSIONS = 3;

function presentRegistry(store: ValueState<SessionRegistry>): SessionRegistry {
  if (store.state === "absent") throw new Error("Registry was not created");
  return store.value;
}

async function createOtherSession(registry: SessionRegistry, root: string, index: number): Promise<LiveSession> {
  const identity = randomUUID();
  return {
    identity,
    name: await registry.instanceName(root, identity),
    cwd: root,
    pid: process.pid,
    updatedAt: Date.now(),
    pane: `w1:p${index + 2}`,
    tab: "w1:t1",
    workspace: "w1",
    sessionId: `other-${index}`,
    branch: "no git",
    processStart: await processStartIdentity(process.pid),
    context: { usageState: "unavailable" },
    status: "idle",
    owned: true,
    historyEver: false,
    cleanupSafe: false,
  };
}

function createRenumberCommand(registry: SessionRegistry, root: string, sessions: LiveSession[]): HerdrCommand {
  return async (args) => {
    if (args[1] !== "current") return {};
    if (sessions.length === 0) {
      for (let index = 0; index < SAMPLE_ACTIVE_SESSIONS; index++) {
        const row = await createOtherSession(registry, root, index);
        sessions.push(row);
        await registry.publish(row);
      }
    }
    return { pane: { pane_id: "w1:p1", tab_id: "w1:t1", workspace_id: "w1" } };
  };
}

describe("installSessions renumbering", () => {
  test("publication renumbers the pane, agent, and live record after other sessions close", async () => {
    const root = await mkdtemp(join(tmpdir(), "pi-renumber-test-"));
    const previous = { ...process.env };
    const { api, events } = registerFakeApi();
    const names: string[] = [];
    const otherSessions: LiveSession[] = [];
    let store: ValueState<SessionRegistry> = { state: "absent" };
    const token = randomUUID();
    applyEnvironment(environmentFor(root, token));
    const ctx = createRenumberingContext(root);
    try {
      installSessions(api, {
        ...createDefaultSessionDependencies(),
        herdr: (registry) => {
          store = { state: "present", value: registry };
          const command = createRenumberCommand(registry, root, otherSessions);
          return createHerdrSessions(registry, async (args) => {
            if (args[1] === "rename") names.push(`${args[0]}:${args[3]}`);
            return command(args);
          });
        },
      });
      await handlerNamed(events, "session_start")({}, ctx);
      expect(names.map((name) => name.slice(-4))).toEqual(["pi-4", "pi-4"]);
      await handlerNamed(events, "session_shutdown")({ reason: "reload" }, ctx);
      await handlerNamed(events, "session_start")({}, ctx);
      expect(names.at(-1)).toMatch(/pi-4$/);
      const registry = presentRegistry(store);
      for (const row of otherSessions) await registry.remove(row.identity, false);
      await handlerNamed(events, "agent_settled")({}, ctx);
      expect(names.slice(-2).map((name) => name.slice(-4))).toEqual(["pi-1", "pi-1"]);
      expect((await registry.list()).find((row) => row.identity === token)).toMatchObject({
        name: expect.stringMatching(/pi-1$/),
      });
    } finally {
      await handlerNamed(events, "session_shutdown")({ reason: "quit" }, ctx);
      restoreEnvironment(ENVIRONMENT_KEYS, previous);
      await rm(root, { recursive: true, force: true });
    }
  });
});
