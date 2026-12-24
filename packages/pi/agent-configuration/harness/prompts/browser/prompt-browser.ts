import { matchesKey } from "@earendil-works/pi-tui";
import type { SplitViewTheme } from "../../split-view/split-view-frame.ts";
import { computeListScroll, readSplitViewGeometry, type SplitViewFocus } from "../../split-view/split-view-layout.ts";
import { KEY_CTRL_C, KEY_ENTER, KEY_ESCAPE, KEY_TAB } from "../../split-view/terminal-keys.ts";
import {
  COLLECTION_BY_KEY,
  choosePromptTurn,
  PROMPT_BROWSER_KEY_HINT,
  type PromptCollectionName,
  type PromptCollections,
  type PromptSelection,
  TURN_BROWSER_KEY_HINT,
} from "../collect-prompts.ts";
import { applyDetailKey, applyListKey, type ClipboardWriter, copyPromptText } from "./prompt-keys.ts";
import { createItemNavigation, type PromptNavigation } from "./prompt-navigation.ts";
import { createDisplayRowCache, cursorRow, type DisplayRow } from "./prompt-rows.ts";
import { renderBrowserLines, summarizeCollections } from "./render-prompt-browser.ts";

export interface PromptBrowserHost {
  readonly terminal: {
    readonly rows: number;
  };
  requestRender(): void;
}

interface PromptBrowserOptions {
  readonly collections: PromptCollections;
  readonly host: PromptBrowserHost;
  readonly theme: SplitViewTheme;
  readonly done: () => void;
  readonly clipboard: ClipboardWriter;
  readonly selection: PromptSelection;
}

export interface PromptPanel {
  render(width: number): string[];
  invalidate(): void;
  handleInput(data: string): void;
}

export class PromptBrowser implements PromptPanel {
  focus: SplitViewFocus = "detail";
  collection: PromptCollectionName;
  selected = 0;
  navigation: PromptNavigation;
  private offset = 0;
  private pageSize = 1;
  private detailWidth = 1;
  private status = "";
  private closed = false;
  private readonly rowCache = createDisplayRowCache();
  private readonly summaries: Readonly<Record<PromptCollectionName, readonly string[]>>;
  constructor(private readonly options: PromptBrowserOptions) {
    const { collections } = options;
    this.collection = collections.prompts.length > 0 ? "prompts" : "outputs";
    this.navigation = createItemNavigation(collections[this.collection], 0);
    this.summaries = summarizeCollections(collections);
  }

  invalidate(): void {
    this.rowCache.clear();
  }

  render(width: number): string[] {
    const columns = Math.max(0, Math.floor(width));
    const geometry = readSplitViewGeometry(columns, this.options.host.terminal.rows);
    this.detailWidth = geometry.rightWidth;
    this.pageSize = geometry.detailHeight;
    const rows = this.rowCache.rows(this.navigation.units, this.detailWidth);
    this.scrollToCursor(rows);
    return renderBrowserLines({
      columns,
      geometry,
      rows,
      offset: this.offset,
      navigation: this.navigation,
      collection: this.collection,
      focus: this.focus,
      selected: this.selected,
      summaries: this.summaries[this.collection],
      keyHint: this.options.selection.kind === "choose-turn" ? TURN_BROWSER_KEY_HINT : PROMPT_BROWSER_KEY_HINT,
      status: this.status,
      theme: this.options.theme,
    }).slice(0, this.options.host.terminal.rows);
  }

  private scrollToCursor(rows: readonly DisplayRow[]): void {
    const cursorRowIndex = cursorRow(rows, this.navigation.cursor);
    this.offset = computeListScroll({
      previous: this.offset,
      length: rows.length,
      height: this.pageSize,
      selected: cursorRowIndex,
    });
  }

  private select(index: number): void {
    const next = Math.max(0, Math.min(this.options.collections[this.collection].length - 1, index));
    if (next !== this.selected) this.open(this.collection, next);
  }

  private open(collection: PromptCollectionName, index: number): void {
    this.collection = collection;
    this.selected = index;
    this.navigation = createItemNavigation(this.options.collections[collection], index);
    this.offset = 0;
    this.status = "";
    this.rowCache.clear();
  }

  private async copy(text: string): Promise<void> {
    const status = await copyPromptText({
      text,
      clipboard: this.options.clipboard,
      currentNavigation: () => this.navigation,
    });
    if (this.closed) return;
    this.status = status;
    this.options.host.requestRender();
  }

  handleInput(sequence: string): void {
    const isEscapeWithoutSelection = matchesKey(sequence, KEY_ESCAPE) && !this.navigation.anchor.found;
    const shownCollection = COLLECTION_BY_KEY[sequence];
    if (matchesKey(sequence, KEY_CTRL_C) || isEscapeWithoutSelection) {
      this.closed = true;
      this.options.done();
      return;
    }
    if (matchesKey(sequence, KEY_ESCAPE)) {
      this.navigation.anchor = { found: false };
      this.navigation.pending = "";
    } else if (matchesKey(sequence, KEY_ENTER)) {
      this.chooseSelectedTurn();
      return;
    } else if (shownCollection !== undefined) {
      this.open(shownCollection, 0);
    } else if (matchesKey(sequence, KEY_TAB)) {
      this.focus = this.focus === "list" ? "detail" : "list";
      this.navigation.pending = "";
    } else if (!this.handleFocusedKey(sequence)) {
      return;
    }
    this.options.host.requestRender();
  }

  private chooseSelectedTurn(): void {
    const { selection, collections, done } = this.options;
    const items = collections[this.collection];
    if (choosePromptTurn({ selection, items, selected: this.selected, done })) this.closed = true;
  }

  private handleFocusedKey(sequence: string): boolean {
    if (this.focus === "list")
      return applyListKey(sequence, { selected: this.selected, select: (index) => this.select(index) });
    return applyDetailKey(sequence, {
      navigation: this.navigation,
      rows: () => this.rowCache.rows(this.navigation.units, this.detailWidth),
      pageSize: this.pageSize,
      copy: (text) => void this.copy(text),
    });
  }
}
