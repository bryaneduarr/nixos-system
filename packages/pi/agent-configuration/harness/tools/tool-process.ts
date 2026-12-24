import { spawn } from "node:child_process";
import type { Static, TSchema } from "typebox";
import { Value } from "typebox/value";

const NO_TIMEOUT_MS = 0;
const MAX_CAPTURE_BYTES = 32 * 1024 * 1024;
const CHILD_STDIO: ["ignore", "pipe", "pipe"] = ["ignore", "pipe", "pipe"];
const KILL_SIGNAL = "SIGKILL";
const EXIT_CODE_UNKNOWN = 1;
const EXIT_CODE_KILLED = 124;
export const COMMAND_NOT_FOUND_EXIT_CODE = 127;

type ExecCommand =
  | { readonly form: "shell"; readonly shellLine: string }
  | { readonly form: "argv"; readonly argv: readonly [string, ...string[]] };

export type ToolCancellation =
  | { readonly kind: "abortable"; readonly signal: AbortSignal }
  | { readonly kind: "uncancellable" };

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

export async function runCommand(request: ExecRequest): Promise<ExecResult> {
  const { command, cwd, timeoutMs, cancellation } = request;

  return await new Promise<ExecResult>((resolve) => {
    const child =
      command.form === "argv"
        ? spawn(command.argv[0], command.argv.slice(1), {
            cwd,
            shell: false,
            env: process.env,
            stdio: CHILD_STDIO,
          })
        : spawn(command.shellLine, {
            cwd,
            shell: true,
            env: process.env,
            stdio: CHILD_STDIO,
          });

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
            child.kill(KILL_SIGNAL);
          }, timeoutMs)
        : undefined;

    const onAbort = () => {
      killed = true;
      child.kill(KILL_SIGNAL);
    };

    if (cancellation.kind === "abortable") {
      if (cancellation.signal.aborted) {
        onAbort();
      } else {
        cancellation.signal.addEventListener("abort", onAbort, { once: true });
      }
    }

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (cancellation.kind === "abortable") cancellation.signal.removeEventListener("abort", onAbort);
    };

    child.stdout.on("data", (chunk: Buffer) => {
      if (stdout.length < MAX_CAPTURE_BYTES) stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (stderr.length < MAX_CAPTURE_BYTES) stderr += chunk.toString();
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
