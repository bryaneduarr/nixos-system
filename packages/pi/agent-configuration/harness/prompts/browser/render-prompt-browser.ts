import {
  footerLinks,
  frameModal,
  listRow,
  pageTitle,
  SELECTED_ROW_BACKGROUND,
  type SplitViewFooterLink,
  type SplitViewTheme,
  splitPanes,
  THEME_ACCENT,
  THEME_DIM,
  THEME_MUTED,
  THEME_TEXT,
  viewHeader,
} from "../../split-view/split-view-frame.ts";
import { computeListScroll, type SplitViewFocus, type SplitViewGeometry } from "../../split-view/split-view-layout.ts";
import {
  COLLECTION_BY_KEY,
  COLLECTION_EMPTY_TEXT,
  COLLECTION_LABEL,
  type PromptCollectionName,
  type PromptCollections,
  type PromptItem,
} from "../collect-prompts.ts";
import type { PromptNavigation } from "./prompt-navigation.ts";
import { type DisplayRow, type Grapheme, safeDisplay, WHITESPACE_RUN_PATTERN } from "./prompt-rows.ts";
import type { TextRange } from "./prompt-selection.ts";

interface BrowserRenderInput {
  readonly columns: number;
  readonly geometry: SplitViewGeometry;
  readonly rows: readonly DisplayRow[];
  readonly offset: number;
  readonly navigation: PromptNavigation;
  readonly collection: PromptCollectionName;
  readonly focus: SplitViewFocus;
  readonly selected: number;
  readonly summaries: readonly string[];
  readonly keyHint: string;
  readonly status: string;
  readonly theme: SplitViewTheme;
}

interface PromptListOptions {
  readonly summaries: readonly string[];
  readonly selected: number;
  readonly geometry: SplitViewGeometry;
  readonly theme: SplitViewTheme;
}

interface PromptRowOptions {
  readonly row: DisplayRow;
  readonly navigation: PromptNavigation;
  readonly focused: boolean;
  readonly theme: SplitViewTheme;
}

function collectionLinks(shown: PromptCollectionName): SplitViewFooterLink[] {
  return Object.entries(COLLECTION_BY_KEY).map(([key, collection]) => ({
    key,
    name: COLLECTION_LABEL[collection],
    active: collection === shown,
  }));
}

function renderPromptList({ summaries, selected, geometry, theme }: PromptListOptions): string[] {
  const listStart = computeListScroll({
    previous: 0,
    length: summaries.length,
    height: geometry.listHeight,
    selected,
  });
  return summaries.slice(listStart, listStart + geometry.listHeight).map((summary, index) => {
    const isSelected = listStart + index === selected;
    return listRow({
      text: theme.fg(isSelected ? THEME_ACCENT : THEME_TEXT, summary),
      width: geometry.leftWidth,
      isSelected,
      theme,
    });
  });
}

function isUnitInSpan(unit: Grapheme, span: TextRange): boolean {
  return unit.start < span[1] && unit.end > span[0];
}

function renderPromptRow({ row, navigation, focused, theme }: PromptRowOptions): string {
  const selection = navigation.range();
  return row
    .map((cell) => {
      const unit = navigation.units[cell.index];
      const selected = selection.found && unit !== undefined && isUnitInSpan(unit, selection.range);
      const cursor = focused && cell.index === navigation.cursor;
      const text = cell.text || (selected || cursor ? " " : "");
      if (selected) return theme.bg(SELECTED_ROW_BACKGROUND, text);
      if (cursor) return theme.bg(SELECTED_ROW_BACKGROUND, theme.fg(THEME_ACCENT, text));
      return text;
    })
    .join("");
}

function bodyLines(input: BrowserRenderInput): string[] {
  const { geometry, theme } = input;
  if (input.summaries.length === 0) return [theme.fg(THEME_DIM, COLLECTION_EMPTY_TEXT[input.collection])];
  const list = renderPromptList({ summaries: input.summaries, selected: input.selected, geometry, theme });
  const detail = input.rows
    .slice(input.offset, input.offset + geometry.detailHeight)
    .map((row) => renderPromptRow({ row, navigation: input.navigation, focused: input.focus === "detail", theme }));
  return splitPanes({ list, detail, geometry, focus: input.focus, theme });
}

export function renderBrowserLines(input: BrowserRenderInput): string[] {
  const { geometry, theme, collection } = input;
  const count = `${input.summaries.length} ${COLLECTION_LABEL[collection].toLowerCase()}`;
  const lines = [
    ...viewHeader(theme.fg(THEME_MUTED, `${count}  ${input.keyHint}`), geometry.contentWidth, theme),
    pageTitle(COLLECTION_LABEL[collection], theme),
    ...bodyLines(input),
    footerLinks({ links: collectionLinks(collection), status: input.status, width: geometry.contentWidth, theme }),
  ];
  return frameModal(lines, input.columns, theme);
}

function summarizePrompt(prompt: PromptItem): string {
  return safeDisplay(`${prompt.label} ${prompt.text.replace(WHITESPACE_RUN_PATTERN, " ")}`);
}

export function summarizeCollections(collections: PromptCollections): Readonly<Record<PromptCollectionName, string[]>> {
  return {
    prompts: collections.prompts.map(summarizePrompt),
    outputs: collections.outputs.map(summarizePrompt),
  };
}
