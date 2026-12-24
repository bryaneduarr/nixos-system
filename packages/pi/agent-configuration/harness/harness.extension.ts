import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { installActivityEvents } from "./activity/events/activity-events.ts";
import { installPromptPreviews } from "./prompts/install-prompt-previews.ts";
import { installSessions } from "./sessions/install/install-sessions.ts";
import { registerSessionStatsCommand } from "./sessions/stats/format-session-stats.ts";
import {
  installSubagentEvents,
  registerSubagentCancelCommand,
  registerSubagentStatusCommand,
} from "./subagents/subagent-registry.ts";
import { registerTaskTool } from "./subagents/task-tool.ts";
import { codemodeRendererResolver } from "./tool-rendering/codemode-renderers.ts";
import { installWorkingEvents } from "./tool-rendering/harness-renderers.ts";
import { registerEditTool } from "./tools/edit/edit-tool.ts";
import { installToolEvents, registerHarnessStatusCommand } from "./tools/harness-tools.ts";
import { registerReadTool } from "./tools/read/read-tool.ts";
import { registerRunTool } from "./tools/run/run-tool.ts";
import { registerSearchTool } from "./tools/search/search-tool.ts";
import {
  installApiErrorRenderer,
  installThinkingBoxRenderer,
  installWarningRenderer,
} from "./transcript/box-renderers.ts";
import { installCardRenderers } from "./transcript/cards.ts";
import { transformTranscriptMarkdown } from "./transcript/transcript-markdown.ts";
import { installTurnHistory } from "./transcript/turn-history.ts";

function installHarnessPresentation(pi: ExtensionAPI): void {
  installActivityEvents(pi);
  installWorkingEvents(pi);
  installPromptPreviews(pi);
  installTurnHistory(pi);
  pi.registerMarkdownTransformer(transformTranscriptMarkdown);
  installApiErrorRenderer(pi);
  installCardRenderers(pi);
  installThinkingBoxRenderer(pi);
  installWarningRenderer(pi);
  pi.registerToolRenderer(codemodeRendererResolver);
}

export default function harnessExtension(pi: ExtensionAPI): void {
  registerSearchTool(pi);
  registerReadTool(pi);
  registerEditTool(pi);
  registerRunTool(pi);

  registerTaskTool(pi);
  registerSubagentStatusCommand(pi);
  registerSubagentCancelCommand(pi);
  installSubagentEvents(pi);

  installHarnessPresentation(pi);
  installSessions(pi);
  installToolEvents(pi);
  registerHarnessStatusCommand(pi);
  registerSessionStatsCommand(pi);
}
