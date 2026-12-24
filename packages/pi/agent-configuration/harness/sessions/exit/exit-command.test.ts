import { describe, expect, test } from "bun:test";
import type { ExitTarget } from "../cleanup/cleanup-target.ts";
import type { HerdrCommand } from "../herdr/herdr-command.ts";
import { handlerNamed } from "../install/install-sessions.test-double.ts";
import { exitHarness, installExit } from "./exit-command.test-double.ts";
import { captureExitTarget } from "./exit-state.ts";

describe("captureExitTarget", () => {
  test("preflight proves current pane and process without manager ownership or history", async () => {
    const pane = { pane_id: "w1:p2", tab_id: "w1:t1", workspace_id: "w1" };
    const command: HerdrCommand = async () => ({
      pane,
      process_info: { pane_id: pane.pane_id, shell_pid: process.ppid, foreground_processes: [{ pid: process.pid }] },
    });
    const target = await captureExitTarget("/tmp/sample.sock", command);
    expect(target).toMatchObject({
      pane: pane.pane_id,
      mode: "explicit-exit",
      pid: process.pid,
      shellPid: process.ppid,
    });
    expect(target.processStart).toBeTruthy();
    expect(target.shellStart).toBeTruthy();
    await expect(captureExitTarget("/tmp/sample.sock", async () => ({ pane, process_info: {} }))).rejects.toThrow(
      "cannot prove",
    );
    let currents = 0;
    await expect(
      captureExitTarget("/tmp/sample.sock", async (args) => {
        const result = await command(args);
        if (args[1] === "current" && ++currents > 1) return { ...result, pane: { ...pane, pane_id: "w1:p3" } };
        return result;
      }),
    ).rejects.toThrow("Current pane changed");
  });
});

describe("explicit exit with Herdr", () => {
  test("Herdr preflight failure leaves Pi running and reports an actionable error", async () => {
    const previous = process.env.HERDR_ENV;
    process.env.HERDR_ENV = "1";
    const h = exitHarness();
    let workers = 0;
    try {
      installExit(h.api, {
        command: () => async () => {
          throw new Error("unsafe process identity");
        },
        schedule: async () => {
          workers++;
          return () => {};
        },
      });
      h.reset();
      await handlerNamed(h.commands, "exit")("", h.ctx);
      expect(h.effects).toEqual([]);
      expect(workers).toBe(0);
      expect(h.notifications.at(-1)).toContain("retry /exit");
    } finally {
      h.reset();
      if (previous === undefined) delete process.env.HERDR_ENV;
      else process.env.HERDR_ENV = previous;
    }
  });
});

describe("explicit exit schedules Herdr cleanup", () => {
  test("Herdr explicit exit schedules once, survives quit, and cancels on reload", async () => {
    const previous = { env: process.env.HERDR_ENV, socket: process.env.HERDR_SOCKET_PATH };
    process.env.HERDR_ENV = "1";
    process.env.HERDR_SOCKET_PATH = "/dev/null";
    const h = exitHarness();
    const targets: ExitTarget[] = [];
    let cancelled = 0;
    const pane = { pane_id: "w1:p2", tab_id: "w1:t1", workspace_id: "w1" };
    const command: HerdrCommand = async () => ({
      pane,
      process_info: { pane_id: pane.pane_id, shell_pid: process.ppid, foreground_processes: [{ pid: process.pid }] },
    });
    try {
      installExit(h.api, {
        command: () => command,
        schedule: async (target) => {
          targets.push(target);
          return () => {
            cancelled++;
          };
        },
      });
      h.reset();
      h.activity("draft", true, true);
      await handlerNamed(h.commands, "exit")("", h.ctx);
      expect(targets).toEqual([]);
      h.approve();
      await handlerNamed(h.commands, "exit")("", h.ctx);
      await handlerNamed(h.shortcuts, "ctrl+alt+q")(h.ctx);
      expect(targets).toHaveLength(1);
      expect(targets.map((target) => target.mode)).toEqual(["explicit-exit"]);
      expect(targets.map((target) => "owned" in target)).toEqual([false]);
      expect(h.effects.slice(-2)).toEqual(["shutdown", "abort"]);
      handlerNamed(h.events, "session_shutdown")({ reason: "quit" });
      expect(cancelled).toBe(0);
      h.reset();
      expect(cancelled).toBe(1);
    } finally {
      h.reset();
      if (previous.env === undefined) delete process.env.HERDR_ENV;
      else process.env.HERDR_ENV = previous.env;
      if (previous.socket === undefined) delete process.env.HERDR_SOCKET_PATH;
      else process.env.HERDR_SOCKET_PATH = previous.socket;
    }
  });
});

describe("explicit exit command", () => {
  test("explicit exit confirms busy work, pending messages and drafts, cancellation has no effects", async () => {
    const previous = process.env.HERDR_ENV;
    delete process.env.HERDR_ENV;
    const h = exitHarness();
    try {
      installExit(h.api, { command: () => async () => ({}), schedule: async () => () => {} });
      h.reset();
      h.activity("draft", true, true);
      await handlerNamed(h.commands, "exit")("", h.ctx);
      expect(h.effects).toHaveLength(1);
      expect(h.effects[0]).toContain("active work, pending messages, the editor draft");
      h.approve();
      await handlerNamed(h.shortcuts, "ctrl+alt+q")(h.ctx);
      expect(h.effects.slice(-2)).toEqual(["shutdown", "abort"]);
      const count = h.effects.length;
      await handlerNamed(h.commands, "exit")("", h.ctx);
      installExit(h.api, { command: () => async () => ({}), schedule: async () => () => {} });
      await handlerNamed(h.shortcuts, "ctrl+alt+q")(h.ctx);
      expect(h.effects).toHaveLength(count);
    } finally {
      h.reset();
      if (previous === undefined) delete process.env.HERDR_ENV;
      else process.env.HERDR_ENV = previous;
    }
  });

  test("reload while confirming prevents stale context shutdown", async () => {
    const h = exitHarness();
    installExit(h.api, { command: () => async () => ({}), schedule: async () => () => {} });
    h.reset();
    h.activity("draft", false, false);
    let resolve: (value: boolean) => void = () => {};
    h.setConfirm(
      () =>
        new Promise<boolean>((done) => {
          resolve = done;
        }),
    );
    const attempt = handlerNamed(h.commands, "exit")("", h.ctx);
    await handlerNamed(h.shortcuts, "ctrl+alt+q")(h.ctx);
    h.reset();
    resolve(true);
    await attempt;
    expect(h.effects).toEqual([]);
  });
});
