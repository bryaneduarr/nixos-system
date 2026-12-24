import { fileURLToPath } from "node:url";
import { createWorkerHerdrCommand } from "../herdr/herdr-command.ts";
import { processStartIdentity } from "../session-environment.ts";
import { isExplicitExitTarget, isSessionCleanupTarget } from "./cleanup-target.ts";
import { closeAfterExit, type PaneCloseDependencies, sleep } from "./close-pane.ts";

export async function cleanupAfterExit(sessionRow: unknown, dependencies: PaneCloseDependencies): Promise<boolean> {
  if (!isSessionCleanupTarget(sessionRow)) return false;
  return closeAfterExit(
    {
      pid: sessionRow.pid,
      processStart: sessionRow.processStart,
      pane: sessionRow.pane,
      tab: sessionRow.tab,
      workspace: sessionRow.workspace,
      shell: { required: false },
    },
    dependencies,
  );
}

export async function explicitExitAfterExit(
  explicitExitRow: unknown,
  dependencies: PaneCloseDependencies,
): Promise<boolean> {
  if (!isExplicitExitTarget(explicitExitRow)) return false;
  return closeAfterExit(
    {
      pid: explicitExitRow.pid,
      processStart: explicitExitRow.processStart,
      pane: explicitExitRow.pane,
      tab: explicitExitRow.tab,
      workspace: explicitExitRow.workspace,
      shell: { required: true, pid: explicitExitRow.shellPid, start: explicitExitRow.shellStart },
    },
    dependencies,
  );
}

function workerDependencies(socket: string): PaneCloseDependencies {
  return { command: createWorkerHerdrCommand(socket), identity: processStartIdentity, wait: sleep };
}

async function runCleanupWorker(payloadText: string): Promise<void> {
  const payload: unknown = JSON.parse(payloadText);
  if (isExplicitExitTarget(payload)) {
    await explicitExitAfterExit(payload, workerDependencies(payload.socket));
    return;
  }
  if (isSessionCleanupTarget(payload)) await cleanupAfterExit(payload, workerDependencies(payload.socket));
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2]) {
  runCleanupWorker(process.argv[2]).catch(() => {});
}
