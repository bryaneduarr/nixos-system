import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import type { SplitViewTheme } from "../split-view/split-view-frame.ts";
import { OVERLAY_ANCHOR, OVERLAY_MARGIN, OVERLAY_MAX_HEIGHT, OVERLAY_WIDTH } from "../split-view/split-view-layout.ts";
import { ELLIPSIS } from "../values/text-lines.ts";
import { PromptBrowser, type PromptBrowserHost, type PromptPanel } from "./browser/prompt-browser.ts";
import type { ClipboardWriter } from "./browser/prompt-keys.ts";
import { NEWLINE_CHARACTER } from "./browser/prompt-rows.ts";
import type { PromptCollections, PromptSelection } from "./collect-prompts.ts";

const PREVIEW_LINES = 3;
const PREVIEW_SOURCE_LIMIT = 2000;
const PREVIEW_RESERVED_COLUMNS = 4;
const MIN_FENCE_LENGTH = 3;
const MARKDOWN_SYNTAX_PATTERN = /[`*_~#>|<$\\[\]]|^\s*(?:[-+=]|\d+[.)])/;

export interface PromptOverlayOptions {
  readonly overlay: true;
  readonly overlayOptions: {
    readonly anchor: "center";
    readonly width: `${number}%`;
    readonly maxHeight: `${number}%`;
    readonly margin: number;
  };
}

export type PromptBrowserFactory<T> = (
  host: PromptBrowserHost,
  theme: SplitViewTheme,
  keybindings: object,
  done: (result: T) => void,
) => PromptPanel;

export interface PromptViewerUi {
  custom<T>(factory: PromptBrowserFactory<T>, options: PromptOverlayOptions): Promise<T>;
}

interface ViewPromptRequest {
  readonly ui: PromptViewerUi;
  readonly collections: PromptCollections;
  readonly clipboard: ClipboardWriter;
  readonly selection: PromptSelection;
}

function showAsTyped(lines: readonly string[]): string {
  const text = lines.join(NEWLINE_CHARACTER);
  if (!lines.some((line) => MARKDOWN_SYNTAX_PATTERN.test(line))) return text;

  const backtickRuns = text.match(/`+/g) ?? [];
  const fenceLength = Math.max(MIN_FENCE_LENGTH, ...backtickRuns.map((run) => run.length + 1));
  const fence = "`".repeat(fenceLength);
  return [fence, text, fence].join(NEWLINE_CHARACTER);
}

export function previewPrompt(text: string, width: number): string {
  const contentWidth = Math.max(1, width - PREVIEW_RESERVED_COLUMNS);
  const prefix = text.slice(0, PREVIEW_SOURCE_LIMIT);
  const lines = wrapTextWithAnsi(prefix, contentWidth);
  const isTruncated = prefix.length < text.length || lines.length > PREVIEW_LINES;

  if (!isTruncated) return text;

  const shownLines = lines.slice(0, PREVIEW_LINES);
  const lastLine = shownLines.at(-1);
  if (lastLine === undefined) return text;
  const markerWidth = visibleWidth(ELLIPSIS);
  const truncatedLastLine = `${truncateToWidth(lastLine, Math.max(0, contentWidth - markerWidth), "")}${ELLIPSIS}`;

  return showAsTyped([...shownLines.slice(0, -1), truncatedLastLine]);
}

export async function viewPrompt({ ui, collections, clipboard, selection }: ViewPromptRequest): Promise<void> {
  await ui.custom<void>(
    (host, theme, _keybindings, done) => new PromptBrowser({ collections, host, theme, done, clipboard, selection }),
    {
      overlay: true,
      overlayOptions: {
        anchor: OVERLAY_ANCHOR,
        width: OVERLAY_WIDTH,
        maxHeight: OVERLAY_MAX_HEIGHT,
        margin: OVERLAY_MARGIN,
      },
    },
  );
}
