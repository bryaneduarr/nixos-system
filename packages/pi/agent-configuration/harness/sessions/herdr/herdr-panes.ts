import { randomUUID } from "node:crypto";
import { Type } from "typebox";
import { Value } from "typebox/value";
import { hasErrorCode } from "../../values/error-codes.ts";
import { isUnknownArray } from "../../values/value-state.ts";
import type { SessionRegistry } from "../registry/session-registry.ts";
import type { LiveSession } from "../registry/session-row.ts";
import { PI_MANAGED_SESSION_VARIABLE, PI_SESSION_REGISTRY_VARIABLE } from "../session-environment.ts";
import {
  AGENT_LAUNCH_PENDING_CODE,
  AGENT_START_TIMEOUT_MS,
  HERDR_AGENT_FOCUS,
  HERDR_AGENT_RENAME,
  HERDR_AGENT_START,
  HERDR_CWD_FLAG,
  HERDR_DIRECTION_FLAG,
  HERDR_ENV_FLAG,
  HERDR_KIND_FLAG,
  HERDR_NO_FOCUS_FLAG,
  HERDR_PANE_FLAG,
  HERDR_PANE_GET,
  HERDR_PANE_LAYOUT,
  HERDR_PANE_PROCESS_INFO,
  HERDR_PANE_RENAME,
  HERDR_PANE_SPLIT,
  HERDR_TIMEOUT_FLAG,
  type HerdrCommand,
  PANE_ID_PATTERN,
  PANE_MIN_SPLIT_RATIO,
  PI_AGENT_NAME,
  readObjectValue,
  SESSION_REGISTRATION_POLL_MS,
  SESSION_REGISTRATION_TIMEOUT_MS,
  TAB_ID_PATTERN,
  WORKSPACE_ID_PATTERN,
} from "./herdr-command.ts";

const HerdrPaneSchema = Type.Object({
  pane_id: Type.String({ pattern: PANE_ID_PATTERN.source }),
  tab_id: Type.String({ pattern: TAB_ID_PATTERN.source }),
  workspace_id: Type.String({ pattern: WORKSPACE_ID_PATTERN.source }),
});

interface SessionRegistrationWait {
  readonly registry: SessionRegistry;
  readonly token: string;
  readonly pane: string;
  readonly cwd: string;
}

export interface PaneIdentity {
  readonly pane: string;
  readonly tab: string;
  readonly workspace: string;
}

interface SessionCreation {
  readonly command: HerdrCommand;
  readonly registry: SessionRegistry;
  readonly cwd: string;
  readonly source: PaneIdentity;
}

interface SessionPaneSplit extends SessionCreation {
  readonly token: string;
  readonly name: string;
}

async function awaitSessionRegistration(wait: SessionRegistrationWait): Promise<LiveSession> {
  const { registry, token, pane, cwd } = wait;
  const deadline = Date.now() + SESSION_REGISTRATION_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const ready = (await registry.list()).find((row) => row.identity === token && row.pane === pane && row.cwd === cwd);
    if (ready) return ready;
    await new Promise((resolve) => setTimeout(resolve, SESSION_REGISTRATION_POLL_MS));
  }
  throw new Error("Pi started but did not register. The new pane was left open for inspection.");
}

export function paneIdentity(candidate: unknown): PaneIdentity {
  const paneRecord = readObjectValue(candidate);
  if (!Value.Check(HerdrPaneSchema, paneRecord)) throw new Error("Herdr returned an invalid pane identity");
  const isPaneInWorkspace = paneRecord.pane_id.startsWith(`${paneRecord.workspace_id}:`);
  const isTabInWorkspace = paneRecord.tab_id.startsWith(`${paneRecord.workspace_id}:`);
  if (!isPaneInWorkspace || !isTabInWorkspace) throw new Error("Herdr pane belongs to another workspace");
  return { pane: paneRecord.pane_id, tab: paneRecord.tab_id, workspace: paneRecord.workspace_id };
}

export async function focusSession(command: HerdrCommand, registry: SessionRegistry, row: LiveSession): Promise<void> {
  const live = (await registry.list()).find((candidate) => candidate.identity === row.identity);
  if (!live || live.pane !== row.pane || live.sessionId !== row.sessionId) {
    throw new Error("Session is no longer live");
  }
  const pane = readObjectValue((await command([...HERDR_PANE_GET, live.pane])).pane);
  const location = paneIdentity(pane);
  const processInfo = readObjectValue((await command([...HERDR_PANE_PROCESS_INFO, live.pane])).process_info);
  const processes = processInfo.foreground_processes;
  const matchesProcess =
    isUnknownArray(processes) &&
    processes.some((foregroundProcess) => readObjectValue(foregroundProcess).pid === live.pid);
  if (pane.agent !== PI_AGENT_NAME || location.tab !== live.tab || !matchesProcess) {
    throw new Error("The destination pane no longer hosts this Pi session");
  }
  await command([...HERDR_AGENT_FOCUS, live.pane]);
}

async function chooseSplitDirection(command: HerdrCommand, pane: string): Promise<"right" | "down"> {
  const layout = readObjectValue((await command([...HERDR_PANE_LAYOUT, pane])).layout);
  const sourcePane = isUnknownArray(layout.panes)
    ? layout.panes.find((candidate) => readObjectValue(candidate).pane_id === pane)
    : undefined;
  const { width, height } = readObjectValue(readObjectValue(sourcePane).rect);
  if (typeof width !== "number" || typeof height !== "number" || width <= 0 || height <= 0) {
    throw new Error("Herdr returned invalid pane dimensions");
  }
  return width >= height * PANE_MIN_SPLIT_RATIO ? "right" : "down";
}

async function splitSessionPane(split: SessionPaneSplit): Promise<void> {
  const { command, registry, cwd, source, token, name } = split;
  const env = [
    HERDR_ENV_FLAG,
    `${PI_MANAGED_SESSION_VARIABLE}=${token}`,
    HERDR_ENV_FLAG,
    `${PI_SESSION_REGISTRY_VARIABLE}=${registry.directory}`,
  ];
  const direction = await chooseSplitDirection(command, source.pane);
  const splitResponse = await command([
    ...HERDR_PANE_SPLIT,
    source.pane,
    HERDR_DIRECTION_FLAG,
    direction,
    HERDR_CWD_FLAG,
    cwd,
    ...env,
    HERDR_NO_FOCUS_FLAG,
  ]);
  const target = paneIdentity(splitResponse.pane);
  const isSibling = target.tab === source.tab && target.workspace === source.workspace && target.pane !== source.pane;
  if (!isSibling) throw new Error("Herdr did not create a sibling pane");
  await command([...HERDR_PANE_RENAME, target.pane, name]);
  await command([
    ...HERDR_AGENT_START,
    name,
    HERDR_KIND_FLAG,
    PI_AGENT_NAME,
    HERDR_PANE_FLAG,
    target.pane,
    HERDR_TIMEOUT_FLAG,
    String(AGENT_START_TIMEOUT_MS),
  ]);
  const ready = await awaitSessionRegistration({ registry, token, pane: target.pane, cwd });
  await focusSession(command, registry, ready);
}

export async function createSessionPane(creation: SessionCreation): Promise<void> {
  const token = randomUUID();
  const name = await creation.registry.instanceName(creation.cwd, token);
  try {
    await splitSessionPane({ ...creation, token, name });
  } catch (error) {
    const registered = (await creation.registry.list()).some((row) => row.identity === token);
    if (!registered) await creation.registry.remove(token, false);
    throw error;
  }
}

export async function nameHerdrPane(command: HerdrCommand, location: PaneIdentity, name: string): Promise<boolean> {
  await command([...HERDR_PANE_RENAME, location.pane, name]);
  try {
    await command([...HERDR_AGENT_RENAME, location.pane, name]);
    return true;
  } catch (error) {
    if (hasErrorCode(error, AGENT_LAUNCH_PENDING_CODE)) return false;
    throw error;
  }
}
