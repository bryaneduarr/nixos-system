import { type ChildProcessByStdio, spawn } from "node:child_process";
import type { Readable } from "node:stream";
import type { Static, TSchema } from "typebox";
import { Value } from "typebox/value";

const NO_TIMEOUT_MS = 0;
const MAX_CAPTURE_CHARS = 32 * 1024 * 1024;
const CHILD_STDIO: ["ignore", "pipe", "pipe"] = ["ignore", "pipe", "pipe"];
const KILL_SIGNAL = "SIGKILL";
const PIPE_CLOSE_GRACE_MS = 200;
const EXIT_CODE_UNKNOWN = 1;
const EXIT_CODE_KILLED = 124;
export const COMMAND_NOT_FOUND_EXIT_CODE = 127;

const runningChildren = new Set<CapturedProcess>();

type ExecCommand =
  | { readonly form: "shell"; readonly shellLine: string }
  | { readonly form: "argv"; readonly argv: readonly [string, ...string[]] };

export type ToolCancellation =
  | { readonly kind: "abortable"; readonly signal: AbortSignal }
  | { readonly kind: "uncancellable" };

type CapturedProcess = ChildProcessByStdio<null, Readable, Readable>;

interface ExecRequest {
  readonly cwd: string;
  readonly command: ExecCommand;
  readonly timeoutMs: number;
  readonly cancellation: ToolCancellation;
}

export interface ExecResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number;
  readonly killed: boolean;
  readonly timedOut: boolean;
}

interface ValidJsonLine<Event> {
  readonly valid: true;
  readonly event: Event;
}

type JsonLineParse<Event> = ValidJsonLine<Event> | { readonly valid: false };

export function parseJsonLine<Schema extends TSchema>(line: string, schema: Schema): JsonLineParse<Static<Schema>> {
  try {
    const decoded: unknown = JSON.parse(line);
    return Value.Check(schema, decoded) ? { valid: true, event: decoded } : { valid: false };
  } catch {
    return { valid: false };
  }
}

function killProcessGroup(child: CapturedProcess): void {
  if (child.pid === undefined) return;
  try {
    process.kill(-child.pid, KILL_SIGNAL);
  } catch {
    child.kill(KILL_SIGNAL);
  }
}

function killRunningChildren(): void {
  for (const child of runningChildren) killProcessGroup(child);
}

function trackChild(child: CapturedProcess): () => void {
  if (runningChildren.size === 0) process.on("exit", killRunningChildren);
  runningChildren.add(child);
  return () => {
    runningChildren.delete(child);
    if (runningChildren.size === 0) process.off("exit", killRunningChildren);
  };
}

function stopChild(child: CapturedProcess): void {
  killProcessGroup(child);
  setTimeout(() => {
    child.stdout.destroy();
    child.stderr.destroy();
  }, PIPE_CLOSE_GRACE_MS);
}

export async function runCommand(request: ExecRequest): Promise<ExecResult> {
  const { command, cwd, timeoutMs, cancellation } = request;

  return await new Promise<ExecResult>((resolve) => {
    const child =
      command.form === "argv"
        ? spawn(command.argv[0], command.argv.slice(1), {
            cwd,
            detached: true,
            shell: false,
            env: process.env,
            stdio: CHILD_STDIO,
          })
        : spawn(command.shellLine, {
            cwd,
            detached: true,
            shell: true,
            env: process.env,
            stdio: CHILD_STDIO,
          });
    const untrackChild = trackChild(child);

    let stdout = "";
    let stderr = "";
    let killed = false;
    let timedOut = false;
    let settled = false;

    const timer =
      timeoutMs > NO_TIMEOUT_MS
        ? setTimeout(() => {
            timedOut = true;
            killed = true;
            stopChild(child);
          }, timeoutMs)
        : undefined;

    const onAbort = () => {
      killed = true;
      stopChild(child);
    };

    if (cancellation.kind === "abortable") {
      if (cancellation.signal.aborted) {
        onAbort();
      } else {
        cancellation.signal.addEventListener("abort", onAbort, { once: true });
      }
    }

    const cleanup = () => {
      untrackChild();
      if (timer) clearTimeout(timer);
      if (cancellation.kind === "abortable") cancellation.signal.removeEventListener("abort", onAbort);
    };

    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      if (stdout.length < MAX_CAPTURE_CHARS) stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      if (stderr.length < MAX_CAPTURE_CHARS) stderr += chunk;
    });

    const finish = (result: ExecResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    child.on("error", (error: Error) => {
      finish({
        stdout,
        stderr: `${stderr}${stderr ? "\n" : ""}${error.message}`,
        code: COMMAND_NOT_FOUND_EXIT_CODE,
        killed,
        timedOut,
      });
    });

    child.on("close", (code) => {
      finish({
        stdout,
        stderr,
        code: code ?? (killed ? EXIT_CODE_KILLED : EXIT_CODE_UNKNOWN),
        killed: killed || timedOut,
        timedOut,
      });
    });
  });
}

export function runArgv(
  cwd: string,
  argv: readonly [string, ...string[]],
  cancellation: ToolCancellation,
): Promise<ExecResult> {
  return runCommand({ command: { form: "argv", argv }, cwd, timeoutMs: NO_TIMEOUT_MS, cancellation });
}

export function toToolCancellation(signal: AbortSignal | undefined): ToolCancellation {
  return signal === undefined ? { kind: "uncancellable" } : { kind: "abortable", signal };
}
