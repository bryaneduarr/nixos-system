import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { ValueState } from "../values/value-state.ts";
import type { InspectorSelection } from "./inspector-overlay.ts";

type InspectorOpener = (ctx: ExtensionContext, selection: InspectorSelection) => void;

interface InspectRequestStore {
  setContext(ctx: ExtensionContext): void;
  setOpener(opener: InspectorOpener): void;
  requestInspection(toolCallId: string): void;
}

function createInspectRequestStore(): InspectRequestStore {
  let currentContext: ValueState<ExtensionContext> = { state: "absent" };
  let openInspector: ValueState<InspectorOpener> = { state: "absent" };

  return {
    setContext(ctx) {
      currentContext = { state: "present", value: ctx };
    },
    setOpener(opener) {
      openInspector = { state: "present", value: opener };
    },
    requestInspection(toolCallId) {
      if (currentContext.state === "absent" || openInspector.state === "absent") return;
      openInspector.value(currentContext.value, { kind: "tool-call", toolCallId });
    },
  };
}

export const inspectRequestStore: InspectRequestStore = createInspectRequestStore();
