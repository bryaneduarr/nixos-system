import { expect, test } from "bun:test";
import { tmpdir } from "node:os";
import { runCommand, type ToolCancellation } from "./tool-process.ts";

const UNCANCELLABLE = { kind: "uncancellable" } as const;
const SOON_MS = 100;
const HANG_LIMIT_MS = 3000;
const EXIT_LIMIT_MS = 1000;

function runShellLine(shellLine: string, timeoutMs: number, cancellation: ToolCancellation) {
  return runCommand({ command: { form: "shell", shellLine }, cwd: tmpdir(), timeoutMs, cancellation });
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function hasExited(pid: number): Promise<boolean> {
  const deadline = Date.now() + EXIT_LIMIT_MS;
  while (isRunning(pid) && Date.now() < deadline) await Bun.sleep(10);
  return !isRunning(pid);
}

test("a timeout stops the children of the shell and returns the output so far", async () => {
  const startedAt = Date.now();
  const result = await runShellLine("sleep 20 & echo $!; wait", SOON_MS, UNCANCELLABLE);

  expect(result).toMatchObject({ timedOut: true, killed: true });
  expect(Date.now() - startedAt).toBeLessThan(HANG_LIMIT_MS);
  expect(Number(result.stdout)).toBeGreaterThan(0);
  expect(await hasExited(Number(result.stdout))).toBe(true);
});

test("cancelling returns even when a child in another process group keeps the output open", async () => {
  const startedAt = Date.now();
  const cancellation = { kind: "abortable", signal: AbortSignal.timeout(SOON_MS) } as const;
  const result = await runShellLine("set -m; sleep 4 & wait", 0, cancellation);

  expect(result).toMatchObject({ timedOut: false, killed: true });
  expect(Date.now() - startedAt).toBeLessThan(HANG_LIMIT_MS);
});

test("a character split across two chunks stays intact", async () => {
  const result = await runShellLine("printf '\\303'; sleep 0.1; printf '\\251'", 0, UNCANCELLABLE);

  expect(result.stdout).toBe("\u00e9");
});
