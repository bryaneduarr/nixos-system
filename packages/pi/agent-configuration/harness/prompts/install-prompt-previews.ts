import { copyToClipboard, type SessionEntry } from "@earendil-works/pi-coding-agent";
import {
  refreshTranscript,
  type TranscriptRefreshUi,
  TURN_MENU_DESCRIPTION,
  TURN_MENU_SHORTCUT,
  turnView,
} from "../transcript/turn-history.ts";
import { collectAgentOutputs, collectPrompts, type PromptSelection } from "./collect-prompts.ts";
import { type PromptViewerUi, viewPrompt } from "./view-prompt.ts";

const PROMPT_BROWSER_DESCRIPTION = "Browse user prompts, the unsent draft, and agent outputs";
const PROMPT_BROWSER_SHORTCUT = "ctrl+alt+u";
const PROMPT_BROWSER_COMMAND = "prompts";
const PROMPT_BROWSER_NO_PROMPTS_MESSAGE = "No prompts, draft, or agent outputs in this branch.";

interface PromptContextUi extends PromptViewerUi, TranscriptRefreshUi {
  notify(message: string, level: "info"): void;
  getEditorText(): string;
}

export interface PromptContext {
  readonly mode: string;
  readonly sessionManager: {
    getBranch(): readonly SessionEntry[];
  };
  readonly ui: PromptContextUi;
}

export interface PromptExtensionApi {
  registerShortcut(
    key: string,
    options: { readonly description: string; readonly handler: (ctx: PromptContext) => Promise<void> },
  ): void;
  registerCommand(
    name: string,
    options: { readonly description: string; readonly handler: (args: string, ctx: PromptContext) => Promise<void> },
  ): void;
}

function registerPromptsCommand(pi: PromptExtensionApi, openPrompt: (ctx: PromptContext) => Promise<void>): void {
  pi.registerCommand(PROMPT_BROWSER_COMMAND, {
    description: PROMPT_BROWSER_DESCRIPTION,
    handler: (_args, ctx) => openPrompt(ctx),
  });
}

export function installPromptPreviews(pi: PromptExtensionApi): void {
  let browserOpen = false;

  const openBrowser = async (ctx: PromptContext, selection: PromptSelection): Promise<void> => {
    if (ctx.mode !== "tui" || browserOpen) return;
    const branch = ctx.sessionManager.getBranch();
    const collections = {
      prompts: collectPrompts(branch, ctx.ui.getEditorText()),
      outputs: collectAgentOutputs(branch),
    };
    if (collections.prompts.length === 0 && collections.outputs.length === 0) {
      ctx.ui.notify(PROMPT_BROWSER_NO_PROMPTS_MESSAGE, "info");
      return;
    }
    browserOpen = true;
    try {
      await viewPrompt({ ui: ctx.ui, collections, clipboard: copyToClipboard, selection });
    } finally {
      browserOpen = false;
    }
  };
  const openPrompt = (ctx: PromptContext): Promise<void> => openBrowser(ctx, { kind: "read-only" });
  const openTurnMenu = (ctx: PromptContext): Promise<void> =>
    openBrowser(ctx, {
      kind: "choose-turn",
      choose: (turnsFromLatest) => {
        turnView.focus(turnsFromLatest);
        refreshTranscript(ctx.ui, "turn-start");
      },
    });

  pi.registerShortcut(PROMPT_BROWSER_SHORTCUT, {
    description: PROMPT_BROWSER_DESCRIPTION,
    handler: openPrompt,
  });
  pi.registerShortcut(TURN_MENU_SHORTCUT, {
    description: TURN_MENU_DESCRIPTION,
    handler: openTurnMenu,
  });
  registerPromptsCommand(pi, openPrompt);
}
