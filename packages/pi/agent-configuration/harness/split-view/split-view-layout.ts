import { visibleWidth } from "@earendil-works/pi-tui";

export const FRAME_CHROME_WIDTH = 4;
export const FRAME_CORNER_COLUMNS = 2;
export const MIN_FRAME_INNER_WIDTH = 4;
const MIN_TWO_PANE_WIDTH = 64;
const MIN_CONTENT_WIDTH = 8;
const MIN_LEFT_WIDTH = 24;
const MAX_LEFT_WIDTH = 44;
const LEFT_PANE_WIDTH_RATIO = 0.34;
export const PANE_DIVIDER_WIDTH = 3;
const BODY_HEIGHT_TERMINAL_RATIO = 0.8;
const BODY_HEIGHT_CHROME_ROWS = 6;
const MIN_BODY_HEIGHT = 6;
const MAX_BODY_HEIGHT = 48;
const STACKED_LIST_HEIGHT_RATIO = 0.38;
const MIN_STACKED_LIST_HEIGHT = 4;
const MIN_STACKED_DETAIL_HEIGHT = 3;
export const DETAIL_TITLE_ROWS = 1;
export const OVERLAY_ANCHOR = "center";
export const OVERLAY_WIDTH = "92%";
export const OVERLAY_MAX_HEIGHT = "88%";
export const OVERLAY_MARGIN = 1;

interface ListScrollRequest {
  readonly previous: number;
  readonly length: number;
  readonly height: number;
  readonly selected: number;
}

export type SplitViewFocus = "list" | "detail";

export interface SplitViewGeometry {
  readonly height: number;
  readonly twoPane: boolean;
  readonly contentWidth: number;
  readonly leftWidth: number;
  readonly rightWidth: number;
  readonly listHeight: number;
  readonly detailHeight: number;
}

export function bodyHeight(terminalRows: number): number {
  const scaledHeight = Math.floor(terminalRows * BODY_HEIGHT_TERMINAL_RATIO) - BODY_HEIGHT_CHROME_ROWS;
  return Math.max(MIN_BODY_HEIGHT, Math.min(MAX_BODY_HEIGHT, scaledHeight));
}

export function computeListScroll({ previous, length, height, selected }: ListScrollRequest): number {
  const maxScroll = Math.max(0, length - height);
  let scroll = Math.min(previous, maxScroll);

  if (selected < scroll) {
    scroll = selected;
  } else if (selected >= scroll + height) {
    scroll = selected - height + 1;
  }

  return Math.max(0, Math.min(maxScroll, scroll));
}

function leftPaneWidth(contentWidth: number): number {
  return Math.max(MIN_LEFT_WIDTH, Math.min(MAX_LEFT_WIDTH, Math.round(contentWidth * LEFT_PANE_WIDTH_RATIO)));
}

export function padCell(text: string, width: number): string {
  const missing = width - visibleWidth(text);
  return missing > 0 ? `${text}${" ".repeat(missing)}` : text;
}

export function readSplitViewGeometry(width: number, terminalRows: number): SplitViewGeometry {
  const height = bodyHeight(terminalRows);
  const twoPane = width >= MIN_TWO_PANE_WIDTH;
  const contentWidth = Math.max(MIN_CONTENT_WIDTH, width - FRAME_CHROME_WIDTH);
  const leftWidth = twoPane ? leftPaneWidth(contentWidth) : contentWidth;
  const rightWidth = twoPane ? Math.max(1, contentWidth - leftWidth - PANE_DIVIDER_WIDTH) : contentWidth;
  const listHeight = twoPane
    ? height
    : Math.max(MIN_STACKED_LIST_HEIGHT, Math.floor((height - DETAIL_TITLE_ROWS) * STACKED_LIST_HEIGHT_RATIO));
  const detailHeight = twoPane ? height : Math.max(MIN_STACKED_DETAIL_HEIGHT, height - listHeight - DETAIL_TITLE_ROWS);
  return { height, twoPane, contentWidth, leftWidth, rightWidth, listHeight, detailHeight };
}
