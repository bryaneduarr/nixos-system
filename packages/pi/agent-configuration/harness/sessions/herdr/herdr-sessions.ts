import type { SessionRegistry } from "../registry/session-registry.ts";
import type { LiveSession } from "../registry/session-row.ts";
import {
  COMPLETION_NOTIFICATION_SOUND,
  COMPLETION_NOTIFICATION_TITLE,
  executeHerdr,
  HERDR_AGENT_FLAG,
  HERDR_BODY_FLAG,
  HERDR_NOTIFICATION_SHOW,
  HERDR_PANE_CURRENT,
  HERDR_PANE_RELEASE_AGENT,
  HERDR_PANE_REPORT_AGENT,
  HERDR_PANE_REPORT_AGENT_SESSION,
  HERDR_SEQUENCE_FLAG,
  HERDR_SESSION_ID_FLAG,
  HERDR_SESSION_PATH_FLAG,
  HERDR_SOUND_FLAG,
  HERDR_SOURCE_FLAG,
  HERDR_STATE_FLAG,
  type HerdrCommand,
  PI_AGENT_NAME,
  PI_HARNESS_SOURCE,
} from "./herdr-command.ts";
import { createSessionPane, focusSession, nameHerdrPane, type PaneIdentity, paneIdentity } from "./herdr-panes.ts";

const defaultHerdrCommand: HerdrCommand = (args) => executeHerdr(args, process.env);

export type SessionReportSource = { readonly kind: "file"; readonly path: string } | { readonly kind: "identifier" };

export interface HerdrSessions {
  readonly current: () => Promise<PaneIdentity>;
  readonly report: (row: LiveSession, source: SessionReportSource) => Promise<void>;
  readonly notifyCompletion: (name: string) => Promise<void>;
  readonly release: (row: LiveSession) => Promise<void>;
  readonly focus: (row: LiveSession) => Promise<void>;
  readonly name: (location: PaneIdentity, name: string) => Promise<boolean>;
  readonly create: (cwd: string, source: PaneIdentity) => Promise<void>;
}

interface SessionStateReport {
  readonly command: HerdrCommand;
  readonly nextSequence: () => string;
  readonly row: LiveSession;
  readonly source: SessionReportSource;
}

async function reportSessionState(report: SessionStateReport): Promise<void> {
  const { command, nextSequence, row, source } = report;
  const reference =
    source.kind === "file" ? [HERDR_SESSION_PATH_FLAG, source.path] : [HERDR_SESSION_ID_FLAG, row.sessionId];
  const common = [row.pane, HERDR_SOURCE_FLAG, PI_HARNESS_SOURCE, HERDR_AGENT_FLAG, PI_AGENT_NAME, ...reference];
  await command([...HERDR_PANE_REPORT_AGENT_SESSION, ...common, HERDR_SEQUENCE_FLAG, nextSequence()]);
  const state = row.status === "working" ? "working" : "idle";
  await command([...HERDR_PANE_REPORT_AGENT, ...common, HERDR_SEQUENCE_FLAG, nextSequence(), HERDR_STATE_FLAG, state]);
}

export function createHerdrSessions(
  registry: SessionRegistry,
  command: HerdrCommand = defaultHerdrCommand,
): HerdrSessions {
  let reportSequence = Date.now() * 1000;
  const nextSequence = (): string => String(++reportSequence);
  return {
    current: async () => paneIdentity((await command(HERDR_PANE_CURRENT)).pane),
    report: (row, source) => reportSessionState({ command, nextSequence, row, source }),
    notifyCompletion: async (name) => {
      await command([
        ...HERDR_NOTIFICATION_SHOW,
        COMPLETION_NOTIFICATION_TITLE,
        HERDR_BODY_FLAG,
        name,
        HERDR_SOUND_FLAG,
        COMPLETION_NOTIFICATION_SOUND,
      ]);
    },
    release: async (row) => {
      await command([
        ...HERDR_PANE_RELEASE_AGENT,
        row.pane,
        HERDR_SOURCE_FLAG,
        PI_HARNESS_SOURCE,
        HERDR_AGENT_FLAG,
        PI_AGENT_NAME,
        HERDR_SEQUENCE_FLAG,
        nextSequence(),
      ]);
    },
    focus: (row) => focusSession(command, registry, row),
    name: (location, name) => nameHerdrPane(command, location, name),
    create: (cwd, source) => createSessionPane({ command, registry, cwd, source }),
  };
}
