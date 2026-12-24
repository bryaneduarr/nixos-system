import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { rainbow } from "pi-powerline-footer/theme.ts";
import { type ModelIdentity, supportsFastMode } from "./codex-models.ts";
import { FAST_MODE_STATUS_KEY, OFF_ACTION, ON_ACTION, STATUS_ACTION, TOGGLE_ACTION } from "./fast-mode-preference.ts";

const COMPLETED_ACTIONS: readonly string[] = [ON_ACTION, OFF_ACTION, TOGGLE_ACTION, STATUS_ACTION];
const CHANGE_ACTIONS: readonly string[] = [ON_ACTION, OFF_ACTION, TOGGLE_ACTION];
const fastLabel = rainbow("fast");

export interface FastModeControls {
  readonly isEnabled: () => boolean;
  readonly isModelSupported: (model: ModelIdentity) => boolean;
  readonly setEnabled: (nextEnabled: boolean, ctx: ExtensionContext) => void;
  readonly updateStatus: (ctx: ExtensionContext) => void;
  readonly restore: (ctx: ExtensionContext) => void;
}

function showStatus(controls: FastModeControls, ctx: ExtensionContext): void {
  const fastState = controls.isEnabled() ? "on" : "off";
  const isCurrentModelSupported = ctx.model !== undefined && controls.isModelSupported(ctx.model);
  const supportText = isCurrentModelSupported
    ? "Current model supports priority."
    : "Current model does not support priority.";
  controls.updateStatus(ctx);
  ctx.ui.notify(`Fast mode is ${fastState}. ${supportText}`, "info");
}

export function registerFastCommand(pi: ExtensionAPI, controls: FastModeControls): void {
  pi.registerCommand("fast", {
    description: "Turn Codex fast mode on or off",
    getArgumentCompletions: (prefix) =>
      COMPLETED_ACTIONS.filter((action) => action.startsWith(prefix)).map((action) => ({
        value: action,
        label: action,
      })),
    handler: async (args, ctx) => {
      let action = args.trim().toLowerCase();

      if (!action && ctx.hasUI) {
        const selection = await ctx.ui.select("Codex fast mode", ["On", "Off"]);
        if (!selection) return;
        action = selection.toLowerCase();
      }

      if (!action || action === STATUS_ACTION) {
        showStatus(controls, ctx);
        return;
      }

      if (!CHANGE_ACTIONS.includes(action)) {
        ctx.ui.notify("Use /fast on, off, toggle, or status.", "warning");
        return;
      }

      const isToggleToOn = action === TOGGLE_ACTION && !controls.isEnabled();
      controls.setEnabled(action === ON_ACTION || isToggleToOn, ctx);
    },
  });
}

export function installFastModeEvents(pi: ExtensionAPI, controls: FastModeControls): void {
  pi.on("session_start", (_event, ctx) => controls.restore(ctx));
  pi.on("session_tree", (_event, ctx) => controls.updateStatus(ctx));
  pi.on("model_select", (_event, ctx) => controls.updateStatus(ctx));
}

export function updateFastModeStatus(ctx: ExtensionContext, enabled: boolean, fastModels: Set<string>): void {
  if (!ctx.hasUI) return;
  const isCurrentModelSupported = ctx.model !== undefined && supportsFastMode(ctx.model, fastModels);
  const isFastActive = enabled && isCurrentModelSupported;
  ctx.ui.setStatus(FAST_MODE_STATUS_KEY, isFastActive ? fastLabel : undefined);
}
