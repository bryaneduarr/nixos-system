import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getKeybindings } from "@earendil-works/pi-tui";
import { canonicalDirectory, resolveSessionRegistryDirectory } from "../registry/registry-directory.ts";
import { createSessionRegistry } from "../registry/session-registry.ts";
import {
  HERDR_API_SOCKET_VARIABLE,
  HERDR_ENVIRONMENT_ENABLED,
  HERDR_ENVIRONMENT_VARIABLE,
  HERDR_SOCKET_PATH_VARIABLE,
  isSessionIdentity,
  PI_MANAGED_SESSION_VARIABLE,
  processSessionIdentity,
  usedSessionIdentities,
} from "../session-environment.ts";
import {
  canReportSession,
  type MonitoredSession,
  PASTE_IMAGE_KEYBINDING,
  SESSION_REFRESH_INTERVAL_MS,
  type SessionDependencies,
  type SessionMonitorState,
} from "./monitor-state.ts";
import { latchSessionHistory, publishSessionMonitor } from "./publish-session.ts";

export async function stopSessionMonitor(state: SessionMonitorState, preserveName: boolean): Promise<void> {
  state.agentActive = false;
  state.branchUpdatedAt = 0;
  if (state.session.state === "absent") return;
  const session = state.session.value;
  state.session = { state: "absent" };
  if (session.timer.state === "present") clearInterval(session.timer.value);
  if (session.removeInputListener.state === "present") session.removeInputListener.value();
  if (session.publishing.state === "present") await session.publishing.value.catch(() => {});
  if (session.latest.state === "present") await session.herdr.release(session.latest.value).catch(() => {});
  await session.registry.remove(session.identity, preserveName);
}

async function readSessionSocket(): Promise<string> {
  const configured = process.env[HERDR_SOCKET_PATH_VARIABLE] || process.env[HERDR_API_SOCKET_VARIABLE];
  if (!configured) throw new Error("Herdr did not provide a session socket");
  return realpath(resolve(configured)).catch(() => resolve(configured));
}

async function resolveSessionIdentity(socket: string): Promise<string> {
  const managed = process.env[PI_MANAGED_SESSION_VARIABLE];
  if (managed !== undefined && isSessionIdentity(managed)) return managed;
  return processSessionIdentity(socket, process.pid);
}

export async function startSessionMonitor(
  state: SessionMonitorState,
  ctx: ExtensionContext,
  dependencies: SessionDependencies,
): Promise<void> {
  await stopSessionMonitor(state, true);
  const isHerdrEnvironment = process.env[HERDR_ENVIRONMENT_VARIABLE] === HERDR_ENVIRONMENT_ENABLED;
  if (!canReportSession(ctx.mode, isHerdrEnvironment)) return;
  try {
    const socket = await readSessionSocket();
    const registry = createSessionRegistry(resolveSessionRegistryDirectory(socket));
    const herdr = dependencies.herdr(registry, socket);
    const pane = await herdr.current();
    const identity = await resolveSessionIdentity(socket);
    const cwd = await canonicalDirectory(ctx.cwd, ctx.cwd);
    state.historyEver ||= usedSessionIdentities.has(identity) || (await registry.hasHistory(identity));
    state.compacting = false;
    const session: MonitoredSession = {
      identity,
      cwd,
      socket,
      registry,
      herdr,
      pane,
      context: ctx,
      name: { state: "absent" },
      latest: { state: "absent" },
      reported: { state: "absent" },
      named: { state: "absent" },
      timer: { state: "absent" },
      removeInputListener: { state: "absent" },
      publishing: { state: "absent" },
    };
    state.session = { state: "present", value: session };
    session.removeInputListener = {
      state: "present",
      value: ctx.ui.onTerminalInput((data) => {
        if (getKeybindings().matches(data, PASTE_IMAGE_KEYBINDING)) {
          latchSessionHistory(state);
          void registry.markUsed(identity).catch(() => {});
        }
        return undefined;
      }),
    };
    await publishSessionMonitor(state);
    session.timer = {
      state: "present",
      value: setInterval(() => void publishSessionMonitor(state).catch(() => {}), SESSION_REFRESH_INTERVAL_MS),
    };
  } catch (error) {
    await stopSessionMonitor(state, false);
    ctx.ui.notify(`Session manager unavailable: ${String(error)}`, "warning");
  }
}
