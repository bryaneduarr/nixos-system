import type { SplitViewTheme } from "../../split-view/split-view-frame.ts";
import type { PromptSelection } from "../collect-prompts.ts";
import { PromptBrowser, type PromptBrowserHost } from "./prompt-browser.ts";
import type { ClipboardWriter } from "./prompt-keys.ts";

export const ENTRY_TIMESTAMP = "2026-01-01T00:00:00.000Z";

const plainTheme: SplitViewTheme = {
  fg: (_color, text) => text,
  bg: (_color, text) => text,
  bold: (text) => text,
};

export function requireElement<T>(elements: readonly T[], index: number, message: string): T {
  const element = elements.at(index);
  if (element === undefined) throw new Error(message);
  return element;
}

export function browser(
  text: string,
  clipboard: ClipboardWriter = () => {},
  selection: PromptSelection = { kind: "read-only" },
) {
  let closed = 0;
  const terminal = { rows: 24 };
  const host: PromptBrowserHost = {
    terminal,
    requestRender: () => {},
  };
  const component = new PromptBrowser({
    collections: {
      prompts: [
        { text, label: "Draft", turn: { kind: "draft" } },
        { text: "older", label: "1.", turn: { kind: "turn", turnsFromLatest: 0 } },
      ],
      outputs: [
        { text: "latest reply", label: "1.", turn: { kind: "turn", turnsFromLatest: 0 } },
        { text: "earlier reply", label: "2.", turn: { kind: "turn", turnsFromLatest: 1 } },
      ],
    },
    host,
    theme: plainTheme,
    done: () => {
      closed++;
    },
    clipboard,
    selection,
  });
  component.render(100);
  return { component, terminal, closed: () => closed };
}

export function keys(component: PromptBrowser, ...inputs: string[]) {
  for (const input of inputs) component.handleInput(input);
}

export async function settle() {
  await Promise.resolve();
  await Promise.resolve();
}
