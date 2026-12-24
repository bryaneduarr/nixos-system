import { describe, expect, test } from "bun:test";
import type { HerdrCommand } from "../herdr/herdr-command.ts";
import { createLiveSession } from "../registry/live-session.test-double.ts";
import { MISSING_FILE_CODE } from "../registry/registry-directory.ts";
import { dedicatedShell, type PaneCloseTarget } from "./close-pane.ts";
import { cleanupAfterExit, explicitExitAfterExit } from "./run-cleanup-worker.ts";
import { type CleanupContext, canCleanup } from "./schedule-cleanup.ts";

const cleanupRow = {
  owned: true,
  historyEver: false,
  cleanupSafe: true,
  processStart: "boot:123",
  pid: 123,
  socket: "/tmp/test-herdr.sock",
  pane: "w2:p3",
  tab: "w2:t2",
  workspace: "w2",
};

const shellTarget: PaneCloseTarget = {
  pid: cleanupRow.pid,
  processStart: cleanupRow.processStart,
  pane: cleanupRow.pane,
  tab: cleanupRow.tab,
  workspace: cleanupRow.workspace,
  shell: { required: false },
};

function createShellPane() {
  return {
    tab: { tab_id: cleanupRow.tab, workspace_id: cleanupRow.workspace, pane_count: 2 },
    pane: {
      pane_id: cleanupRow.pane,
      tab_id: cleanupRow.tab,
      workspace_id: cleanupRow.workspace,
      agent: null,
      agent_status: "idle",
    },
    processInfo: { pane_id: cleanupRow.pane, shell_pid: 4321, foreground_processes: [{ pid: 4321, name: "bash" }] },
  };
}

function idleContext(overrides: Partial<CleanupContext> = {}): CleanupContext {
  return {
    signal: undefined,
    isIdle: () => true,
    hasPendingMessages: () => false,
    ui: { getEditorText: () => "" },
    ...overrides,
  };
}

describe("dedicatedShell", () => {
  test("a pane is dedicated only when it hosts exactly one unmodified shell", () => {
    const { tab, pane, processInfo } = createShellPane();
    expect(dedicatedShell(shellTarget, { tab, pane, processInfo })).toBe(true);
    expect(dedicatedShell(shellTarget, { tab: { ...tab, pane_count: 2 }, pane, processInfo })).toBe(true);
    expect(dedicatedShell(shellTarget, { tab, pane: { ...pane, agent: "replacement" }, processInfo })).toBe(false);
    const foreignForeground = { ...processInfo, foreground_processes: [{ pid: 4322, name: "bash" }] };
    expect(dedicatedShell(shellTarget, { tab, pane, processInfo: foreignForeground })).toBe(false);
  });
});

describe("cleanupAfterExit", () => {
  test("detached cleanup closes only the exact shell pane after the original process exits", async () => {
    const { tab, pane, processInfo } = createShellPane();
    const commands: string[][] = [];
    const command: HerdrCommand = async (args) => {
      commands.push([...args]);
      return { tab, pane, process_info: processInfo };
    };
    const exited = async (): Promise<string> => {
      throw Object.assign(new Error("gone"), { code: MISSING_FILE_CODE });
    };
    const noWait = async (): Promise<void> => {};
    expect(await cleanupAfterExit(cleanupRow, { command, identity: exited, wait: noWait })).toBe(true);
    expect(commands.at(-1)).toEqual(["pane", "close", cleanupRow.pane]);
    expect(commands.some((args) => args[0] === "tab" && args[1] === "close")).toBe(false);
    commands.length = 0;
    expect(
      await cleanupAfterExit(cleanupRow, { command, identity: async () => "boot:replacement", wait: noWait }),
    ).toBe(false);
    expect(commands).toEqual([]);
    expect(
      await cleanupAfterExit({ ...cleanupRow, historyEver: true }, { command, identity: exited, wait: noWait }),
    ).toBe(false);
    let inspections = 0;
    const replaced: HerdrCommand = async (args) => {
      commands.push([...args]);
      if (args[0] === "pane" && args[1] === "get") inspections++;
      return { tab, pane: inspections > 1 ? { ...pane, agent: "pi" } : pane, process_info: processInfo };
    };
    commands.length = 0;
    expect(await cleanupAfterExit(cleanupRow, { command: replaced, identity: exited, wait: noWait })).toBe(false);
    expect(commands.some((args) => args[1] === "close")).toBe(false);
  });
});

describe("explicitExitAfterExit", () => {
  test("explicit worker closes history-bearing unowned sessions only after exact Pi exit and original shell checks", async () => {
    const row = {
      mode: "explicit-exit" as const,
      socket: "/tmp/sample.sock",
      pid: 123,
      processStart: "boot:pi",
      pane: "w1:p2",
      tab: "w1:t1",
      workspace: "w1",
      shellPid: 456,
      shellStart: "boot:shell",
    };
    const tab = { tab_id: row.tab, workspace_id: row.workspace };
    const pane = { pane_id: row.pane, tab_id: row.tab, workspace_id: row.workspace };
    const processInfo = {
      pane_id: row.pane,
      shell_pid: row.shellPid,
      foreground_processes: [{ pid: row.shellPid, name: "bash" }],
    };
    const commands: string[][] = [];
    const command: HerdrCommand = async (args) => {
      commands.push([...args]);
      return { tab, pane, process_info: processInfo };
    };
    const identity = async (pid: number): Promise<string> => {
      if (pid === row.pid) throw Object.assign(new Error("exited"), { code: MISSING_FILE_CODE });
      return row.shellStart;
    };
    const wait = async (): Promise<void> => {};
    expect(await explicitExitAfterExit(row, { command, identity, wait })).toBe(true);
    expect(commands.at(-1)).toEqual(["pane", "close", row.pane]);
    expect(commands.some((args) => args[0] === "tab" && args[1] === "close")).toBe(false);
    for (const check of [async () => "boot:replacement", async () => row.processStart]) {
      commands.length = 0;
      expect(await explicitExitAfterExit(row, { command, identity: check, wait })).toBe(false);
      expect(commands).toEqual([]);
    }
    commands.length = 0;
    const replacedShell = async (pid: number): Promise<string> =>
      pid === row.shellPid ? "boot:new-shell" : identity(pid);
    expect(await explicitExitAfterExit(row, { command, identity: replacedShell, wait })).toBe(false);
    expect(commands.some((args) => args[1] === "close")).toBe(false);
    const foreignProcess: HerdrCommand = async () => ({
      tab,
      pane,
      process_info: {
        ...processInfo,
        foreground_processes: [...processInfo.foreground_processes, { pid: 789, name: "vim" }],
      },
    });
    expect(await explicitExitAfterExit(row, { command: foreignProcess, identity, wait })).toBe(false);
    let inspections = 0;
    const replacedPane: HerdrCommand = async (args) => {
      if (args[0] === "pane" && args[1] === "get") inspections++;
      return { tab, pane: inspections > 1 ? { ...pane, agent: "replacement" } : pane, process_info: processInfo };
    };
    expect(await explicitExitAfterExit(row, { command: replacedPane, identity, wait })).toBe(false);
  });
});

describe("canCleanup", () => {
  test("cleanup requires owned untouched empty idle sessions and all activity guards", () => {
    const row = createLiveSession({ owned: true });
    const ctx = idleContext();
    const check = { row, ctx, compacting: false, userBash: false };
    expect(canCleanup(check)).toBe(true);
    for (const override of [{ owned: false }, { historyEver: true }])
      expect(canCleanup({ ...check, row: { ...row, ...override } })).toBe(false);
    expect(canCleanup({ ...check, compacting: true })).toBe(false);
    expect(canCleanup({ ...check, userBash: true })).toBe(false);
    expect(canCleanup({ ...check, ctx: idleContext({ signal: new AbortController().signal }) })).toBe(false);
    expect(canCleanup({ ...check, ctx: idleContext({ isIdle: () => false }) })).toBe(false);
    expect(canCleanup({ ...check, ctx: idleContext({ hasPendingMessages: () => true }) })).toBe(false);
    const draftContext = idleContext({ ui: { getEditorText: () => "/tmp/attached-image.png" } });
    expect(canCleanup({ ...check, ctx: draftContext })).toBe(false);
  });
});
