import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { Value } from "typebox/value";

export const FAST_MODE_STATUS_KEY = "codex-fast-mode";
export const FAST_MODE_ENTRY_TYPE = "codex-fast-mode";
export const ON_ACTION = "on";
export const OFF_ACTION = "off";
export const TOGGLE_ACTION = "toggle";
export const STATUS_ACTION = "status";
const FAST_MODE_PREFERENCE_FILE_MODE = 0o600;

const FastModeStateSchema = Type.Object({
  enabled: Type.Boolean({ description: "Whether Codex fast mode is turned on." }),
});

type FastModePreferenceLookup = { readonly found: true; readonly enabled: boolean } | { readonly found: false };

function resolveFastModePreferenceFile(): string {
  const stateHome = process.env.XDG_STATE_HOME || join(homedir(), ".local", "state");
  return join(stateHome, "pi", "codex-fast-mode.json");
}

export function readFastModePreference(): FastModePreferenceLookup {
  try {
    const value: unknown = JSON.parse(readFileSync(resolveFastModePreferenceFile(), "utf8"));
    return Value.Check(FastModeStateSchema, value) ? { found: true, enabled: value.enabled } : { found: false };
  } catch {
    return { found: false };
  }
}

export function saveFastModePreference(enabled: boolean): void {
  const file = resolveFastModePreferenceFile();
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(temporary, `${JSON.stringify({ enabled })}\n`, { mode: FAST_MODE_PREFERENCE_FILE_MODE });
  renameSync(temporary, file);
}

function latestSessionFastModeEnabled(ctx: ExtensionContext): boolean {
  let enabled = false;
  for (const entry of ctx.sessionManager.getBranch()) {
    if (entry.type !== "custom" || entry.customType !== FAST_MODE_ENTRY_TYPE) continue;
    const data: unknown = entry.data;
    if (Value.Check(FastModeStateSchema, data)) enabled = data.enabled;
  }
  return enabled;
}

export function resolveFastModeEnabled(ctx: ExtensionContext, preference: FastModePreferenceLookup): boolean {
  return preference.found ? preference.enabled : latestSessionFastModeEnabled(ctx);
}
