import { mkdir, stat } from "node:fs/promises";
import { type Static, Type } from "typebox";
import { Value } from "typebox/value";
import { expandHome, resolveToolPath } from "../tool-paths.ts";
import type { ToolCancellation } from "../tool-process.ts";

const RawRunArgumentsSchema = Type.Object({
  command: Type.Optional(Type.String()),
  run: Type.Optional(Type.String()),
  cwd: Type.Optional(Type.String()),
  timeoutMs: Type.Optional(Type.Integer({ minimum: 1 })),
});

export const DEFAULT_RUN_TIMEOUT_MS = 120_000;

export const RunParamsSchema = Type.Object({
  command: Type.String({ description: "Shell command to execute. Do not start it with `cd`; use cwd instead." }),
  cwd: Type.Optional(
    Type.String({
      description:
        "Directory to run in, absolute or relative to the session directory. Defaults to the session directory and is created when missing.",
    }),
  ),
  timeoutMs: Type.Optional(
    Type.Integer({
      minimum: 1,
      description: `Timeout in milliseconds. Defaults to ${DEFAULT_RUN_TIMEOUT_MS}.`,
    }),
  ),
});

export const DEFAULT_RUN_DIRECTORY = ".";
export const RUN_HEAD_LINES = 60;
export const RUN_TAIL_LINES = 20;

export const MISSING_COMMAND_HINT =
  "command not found: this is NixOS, so use `nix shell nixpkgs#<package> -c <command>` instead of apt, pip, or global installs; find the package with `nix search nixpkgs <name>`.";

const LEADING_CD_PATTERN = /^\s*cd\s+("([^"$`\\]+)"|'([^']+)'|([^\s;&|$`()<>"'\\]+))\s*(?:&&|;)\s*([\s\S]*\S[\s\S]*)$/;

type RunDirectory =
  | {
      readonly state: "ready";
      readonly directory: string;
    }
  | {
      readonly state: "blocked";
      readonly directory: string;
      readonly reason: "not-a-directory" | "cannot-create";
    };

type BlockedRunDirectory = Extract<RunDirectory, { state: "blocked" }>;

type RunParameters = Static<typeof RunParamsSchema>;

export interface ExecuteRunRequest {
  readonly cwd: string;
  readonly parameters: RunParameters;
  readonly cancellation: ToolCancellation;
}

type LeadingCd =
  | {
      readonly kind: "split";
      readonly directory: string;
      readonly command: string;
    }
  | {
      readonly kind: "none";
    };

export type OutputSummary = { readonly found: true; readonly text: string } | { readonly found: false };

export interface RunRequest {
  readonly cwd: string;
  readonly directory: string;
  readonly command: string;
  readonly timeoutMs: number;
  readonly cancellation: ToolCancellation;
}

type ExistingEntry = "directory" | "other" | "missing";

export function describeBlockedRunDirectory(runDirectory: BlockedRunDirectory): string {
  if (runDirectory.reason === "not-a-directory") {
    return `${runDirectory.directory} is not a directory.\nCreate the directory first, then run again.`;
  }
  return `Could not create ${runDirectory.directory}.\nCheck the path and its permissions, then run again.`;
}

export function splitLeadingCd(command: string): LeadingCd {
  const match = LEADING_CD_PATTERN.exec(command);
  if (!match) return { kind: "none" };

  const [, , doubleQuoted, singleQuoted, bare, rest] = match;
  const directory = doubleQuoted ?? singleQuoted ?? bare;
  if (directory === undefined || rest === undefined) return { kind: "none" };

  return { kind: "split", directory, command: rest.trim() };
}

export function prepareRunArguments(rawArguments: unknown): RunParameters {
  if (!Value.Check(RawRunArgumentsSchema, rawArguments)) {
    throw new Error("run expects { command: string, cwd?: string, timeoutMs?: integer }.");
  }
  const command = rawArguments.command ?? rawArguments.run;
  if (command === undefined) throw new Error("run requires 'command'.");

  const timeout = rawArguments.timeoutMs === undefined ? {} : { timeoutMs: rawArguments.timeoutMs };
  if (rawArguments.cwd !== undefined) return { command, cwd: rawArguments.cwd, ...timeout };

  const leadingCd = splitLeadingCd(command);
  if (leadingCd.kind === "none") return { command, ...timeout };

  return { command: leadingCd.command, cwd: leadingCd.directory, ...timeout };
}

async function existingEntry(directory: string): Promise<ExistingEntry> {
  try {
    const entry = await stat(directory);
    return entry.isDirectory() ? "directory" : "other";
  } catch {
    return "missing";
  }
}

async function createDirectory(directory: string): Promise<RunDirectory> {
  try {
    await mkdir(directory, { recursive: true });
    return { state: "ready", directory };
  } catch {
    return { state: "blocked", directory, reason: "cannot-create" };
  }
}

export async function prepareRunDirectory(sessionDirectory: string, requestedDirectory: string): Promise<RunDirectory> {
  const directory = resolveToolPath(sessionDirectory, expandHome(requestedDirectory));
  const entry = await existingEntry(directory);
  if (entry === "directory") return { state: "ready", directory };
  if (entry === "other") return { state: "blocked", directory, reason: "not-a-directory" };
  return createDirectory(directory);
}
