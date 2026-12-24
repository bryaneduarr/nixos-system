import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { ExtensionContext, ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { type Static, Type } from "typebox";
import { socketEnvironment } from "../herdr/herdr-command.ts";
import { type LiveSession, SessionRowSchema } from "../registry/session-row.ts";
import { ABSOLUTE_PATH_PATTERN, PI_MANAGED_SESSION_VARIABLE, processStartIdentity } from "../session-environment.ts";
import { ExitTargetSchema } from "./cleanup-target.ts";

const CleanupSocketSchema = Type.Object({
  socket: Type.String({ pattern: ABSOLUTE_PATH_PATTERN.source }),
});

const CleanupWorkerPayloadSchema = Type.Union([
  ExitTargetSchema,
  Type.Intersect([SessionRowSchema, CleanupSocketSchema]),
]);

export type CleanupCancellation = () => void;

type CleanupWorkerPayload = Static<typeof CleanupWorkerPayloadSchema>;

export interface CleanupContext {
  readonly signal: ExtensionContext["signal"];
  readonly isIdle: () => boolean;
  readonly hasPendingMessages: () => boolean;
  readonly ui: Pick<ExtensionUIContext, "getEditorText">;
}

interface CleanupCheck {
  readonly row: LiveSession;
  readonly ctx: CleanupContext;
  readonly compacting: boolean;
  readonly userBash: boolean;
}

export async function launchCleanupWorker(payload: CleanupWorkerPayload): Promise<CleanupCancellation> {
  const worker = fileURLToPath(new URL("./run-cleanup-worker.ts", import.meta.url));
  const child = spawn(process.execPath, [worker, JSON.stringify(payload)], {
    detached: true,
    stdio: "ignore",
    env: socketEnvironment(payload.socket),
  });
  await new Promise<void>((resolve, reject) => {
    child.once("spawn", resolve);
    child.once("error", reject);
  });
  child.unref();
  return () => {
    child.kill();
  };
}

export async function scheduleCleanup(row: LiveSession, socket: string): Promise<CleanupCancellation> {
  const isOwnedByThisProcess =
    row.owned && row.identity === process.env[PI_MANAGED_SESSION_VARIABLE] && row.pid === process.pid;
  const isUntouched = !row.historyEver && row.cleanupSafe;
  const hasProcessStart = row.processStart !== "";
  const isSameProcess = hasProcessStart && row.processStart === (await processStartIdentity(row.pid));
  if (!isOwnedByThisProcess || !isUntouched || !isSameProcess) throw new Error("Cleanup ownership changed");
  return launchCleanupWorker({ ...row, socket });
}

export function canCleanup(check: CleanupCheck): boolean {
  const { row, ctx, compacting, userBash } = check;
  if (!row.owned || row.historyEver || compacting || userBash || ctx.signal) return false;
  return ctx.isIdle() && !ctx.hasPendingMessages() && ctx.ui.getEditorText() === "";
}
