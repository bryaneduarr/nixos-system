import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

type ActivityHandler = (event: unknown, ctx: ExtensionContext) => unknown;

export interface BranchMessage {
  readonly id: string;
  readonly message: Readonly<Record<string, unknown>>;
}

export function createActivityExtensionApi() {
  const handlers = new Map<string, ActivityHandler>();
  const entries: unknown[] = [];
  const api = {
    on: (name: string, handler: ActivityHandler) => handlers.set(name, handler),
    registerEntryRenderer: () => {},
    registerShortcut: () => {},
    registerCommand: () => {},
    appendEntry: (type: string, data: unknown) => entries.push({ type, data }),
  } as unknown as ExtensionAPI;
  const send = (name: string, ctx: ExtensionContext): void => {
    const handler = handlers.get(name);
    if (handler === undefined) throw new Error(`Missing handler ${name}`);
    handler({}, ctx);
  };
  return { api, send, entries };
}

export function createBranchContext(branch: readonly BranchMessage[]): ExtensionContext {
  return {
    mode: "print",
    cwd: "/tmp",
    ui: { setWidget: () => {} },
    sessionManager: {
      getBranch: () => branch.map((entry) => ({ type: "message", timestamp: "2026-01-01T00:00:00.000Z", ...entry })),
    },
  } as unknown as ExtensionContext;
}
