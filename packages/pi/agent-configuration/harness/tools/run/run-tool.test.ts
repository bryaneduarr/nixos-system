import { afterAll, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WORK_DIR } from "../tool-paths.ts";
import { DEFAULT_RUN_TIMEOUT_MS } from "./run-request.ts";
import { runShell } from "./run-tool.ts";

const LONG_OUTPUT_COMMAND = "echo first; seq 1 5000; echo last";
const createdDirectories: string[] = [];

afterAll(async () => {
  for (const directory of createdDirectories) await rm(directory, { recursive: true, force: true });
});

async function createWorkspace(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "run-tool-"));
  createdDirectories.push(directory);
  return directory;
}

function runIn(directory: string): Promise<string> {
  return runShell({
    cwd: directory,
    directory,
    command: LONG_OUTPUT_COMMAND,
    timeoutMs: DEFAULT_RUN_TIMEOUT_MS,
    cancellation: { kind: "uncancellable" },
  });
}

test("long output shows its start and end and is saved in full", async () => {
  const workspace = await createWorkspace();
  const text = await runIn(workspace);
  const saved = /Full output:\n(\S+)$/.exec(text)?.[1];

  expect(text).toStartWith("exit: 0\n\nfirst\n");
  expect(text).toContain("\n5000\nlast\n");
  expect(saved).toBeDefined();
  expect(await readFile(join(workspace, String(saved)), "utf8")).toEndWith("5000\nlast");
});

test("a log that cannot be saved does not lose the output of the command", async () => {
  const workspace = await createWorkspace();
  await writeFile(join(workspace, WORK_DIR), "a file where the log folder should be");
  const text = await runIn(workspace);

  expect(text).toStartWith("exit: 0\n\nfirst\n");
  expect(text).toContain("\nlast\n");
  expect(text).toContain("Could not save the full output:");
});
