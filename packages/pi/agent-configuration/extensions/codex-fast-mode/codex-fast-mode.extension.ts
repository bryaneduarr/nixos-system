import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { CODEX_RESPONSES_API, loadFastModels, supportsFastMode } from "./codex-models.ts";
import {
  type FastModeControls,
  installFastModeEvents,
  registerFastCommand,
  updateFastModeStatus,
} from "./fast-mode-controls.ts";
import {
  FAST_MODE_ENTRY_TYPE,
  readFastModePreference,
  resolveFastModeEnabled,
  saveFastModePreference,
} from "./fast-mode-preference.ts";
import { streamWithFastMode } from "./fast-mode-stream.ts";

export default function codexFastMode(pi: ExtensionAPI): void {
  let enabled = false;
  let fastModels = loadFastModels();

  function updateStatus(ctx: ExtensionContext): void {
    updateFastModeStatus(ctx, enabled, fastModels);
  }

  pi.registerProvider("harness-codex-fast", {
    api: CODEX_RESPONSES_API,
    streamSimple: (model, context, options) =>
      streamWithFastMode({
        model,
        context,
        options,
        isFastModeActive: enabled && supportsFastMode(model, fastModels),
      }),
  });

  function restore(ctx: ExtensionContext): void {
    enabled = resolveFastModeEnabled(ctx, readFastModePreference());
    fastModels = loadFastModels();
    updateStatus(ctx);
  }

  function setEnabled(nextEnabled: boolean, ctx: ExtensionContext): void {
    const isCurrentModelSupported = ctx.model !== undefined && supportsFastMode(ctx.model, fastModels);
    if (nextEnabled && !isCurrentModelSupported) {
      ctx.ui.notify("Fast mode is unavailable for this model. Select a supported openai-codex model first.", "warning");
      return;
    }

    try {
      saveFastModePreference(nextEnabled);
    } catch {
      ctx.ui.notify("Could not save the fast-mode preference. Fast mode was not changed.", "error");
      return;
    }

    enabled = nextEnabled;
    pi.appendEntry(FAST_MODE_ENTRY_TYPE, { enabled });
    updateStatus(ctx);
  }

  const controls: FastModeControls = {
    isEnabled: () => enabled,
    isModelSupported: (model) => supportsFastMode(model, fastModels),
    setEnabled,
    updateStatus,
    restore,
  };

  installFastModeEvents(pi, controls);

  pi.registerShortcut("ctrl+alt+f", {
    description: "Toggle Codex fast mode",
    handler: async (ctx) => setEnabled(!enabled, ctx),
  });

  registerFastCommand(pi, controls);
}
