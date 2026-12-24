import type { PromptItem } from "../collect-prompts.ts";
import { EMPTY_PROMPT_TEXT, type Grapheme, segmentGraphemes } from "./prompt-rows.ts";
import {
  findLineEdgeIndex,
  findLineRange,
  findSelectionSpan,
  findWordIndex,
  type SelectedTextLookup,
  type SelectionRangeLookup,
  type TextRange,
} from "./prompt-selection.ts";

type SelectionMode = "character" | "line";

export type SelectionAnchor = { readonly found: true; readonly index: number } | { readonly found: false };

export interface PromptNavigation {
  readonly text: string;
  readonly units: readonly Grapheme[];
  cursor: number;
  anchor: SelectionAnchor;
  selection: SelectionMode;
  pending: string;
  move(index: number): void;
  lineRange(index: number): TextRange;
  range(): SelectionRangeLookup;
  selectedText(): SelectedTextLookup;
  toggleSelection(mode: SelectionMode): void;
  word(direction: number): void;
  lineEdge(toLineEnd: boolean): void;
}

export function createPromptNavigation(text: string): PromptNavigation {
  const units = segmentGraphemes(text);
  const navigation: PromptNavigation = {
    text,
    units,
    cursor: 0,
    anchor: { found: false },
    selection: "character",
    pending: "",
    move(index) {
      navigation.cursor = Math.max(0, Math.min(index, Math.max(0, units.length - 1)));
    },
    lineRange(index) {
      return findLineRange(text, units, index);
    },
    range() {
      const anchor = navigation.anchor;
      if (!anchor.found) return { found: false };
      const low = Math.min(anchor.index, navigation.cursor);
      const high = Math.max(anchor.index, navigation.cursor);
      if (navigation.selection === "line") {
        return { found: true, range: [navigation.lineRange(low)[0], navigation.lineRange(high)[1]] };
      }
      return { found: true, range: findSelectionSpan(units, low, high) };
    },
    selectedText() {
      const selection = navigation.range();
      return selection.found ? { found: true, text: text.slice(...selection.range) } : { found: false };
    },
    toggleSelection(mode) {
      const anchor = navigation.anchor;
      if (anchor.found && navigation.selection === mode) {
        navigation.anchor = { found: false };
        return;
      }
      navigation.anchor = anchor.found ? anchor : { found: true, index: navigation.cursor };
      navigation.selection = mode;
    },
    word(direction) {
      navigation.move(findWordIndex(units, navigation.cursor, direction));
    },
    lineEdge(toLineEnd) {
      navigation.move(findLineEdgeIndex(units, navigation.lineRange(navigation.cursor), toLineEnd));
    },
  };
  return navigation;
}

export function createItemNavigation(items: readonly PromptItem[], index: number): PromptNavigation {
  const item = items[index];
  if (item === undefined) return createPromptNavigation(EMPTY_PROMPT_TEXT);
  return createPromptNavigation(item.text);
}
