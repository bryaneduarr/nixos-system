import type { ThemeBg, ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth } from "@earendil-works/pi-tui";
import { ACTIVE_MARKER, INACTIVE_MARKER } from "../values/text-lines.ts";
import {
  FRAME_CHROME_WIDTH,
  FRAME_CORNER_COLUMNS,
  MIN_FRAME_INNER_WIDTH,
  padCell,
  type SplitViewFocus,
  type SplitViewGeometry,
} from "./split-view-layout.ts";

export const TRUNCATION_MARK = "\u2026";
const HORIZONTAL_RULE = "\u2500";
const VERTICAL_RULE = "\u2502";
const STACKED_DETAIL_TITLE = "DETAIL";
const BORDER_COLOR = "borderMuted";
export const SELECTED_ROW_BACKGROUND = "selectedBg";
export const THEME_ACCENT = "accent";
export const THEME_MUTED = "muted";
export const THEME_DIM = "dim";
export const THEME_TEXT = "text";
export const THEME_WARNING = "warning";

export interface SplitViewFooterLink {
  readonly key: string;
  readonly name: string;
  readonly active: boolean;
}

export interface SplitViewTheme {
  fg(color: ThemeColor, text: string): string;
  bg(color: ThemeBg, text: string): string;
  bold(text: string): string;
}

interface FooterLinksInput {
  readonly links: readonly SplitViewFooterLink[];
  readonly status: string;
  readonly width: number;
  readonly theme: SplitViewTheme;
}

interface ListRowOptions {
  readonly text: string;
  readonly width: number;
  readonly isSelected: boolean;
  readonly theme: Pick<SplitViewTheme, "bg">;
}

interface SplitPanesOptions {
  readonly list: readonly string[];
  readonly detail: readonly string[];
  readonly geometry: SplitViewGeometry;
  readonly focus: SplitViewFocus;
  readonly theme: SplitViewTheme;
}

export function formatFooterLink(link: Pick<SplitViewFooterLink, "key" | "name">, marker: string): string {
  return `${marker}${link.key} ${link.name}`;
}

export function footerLinks({ links, status, width, theme }: FooterLinksInput): string {
  const linkText = links
    .map((link) =>
      link.active
        ? theme.bold(theme.fg(THEME_ACCENT, formatFooterLink(link, ACTIVE_MARKER)))
        : theme.fg(THEME_MUTED, formatFooterLink(link, INACTIVE_MARKER)),
    )
    .join("  ");
  const message = status ? theme.fg(THEME_ACCENT, `  ${status}`) : "";
  return truncateToWidth(`${linkText}${message}`, width, "", true);
}

export function frameModal(lines: readonly string[], width: number, theme: Pick<SplitViewTheme, "fg">): string[] {
  const innerWidth = Math.max(MIN_FRAME_INNER_WIDTH, width - FRAME_CHROME_WIDTH);
  const horizontalRule = HORIZONTAL_RULE.repeat(Math.max(0, width - FRAME_CORNER_COLUMNS));
  const sideBorder = theme.fg(BORDER_COLOR, VERTICAL_RULE);
  const top = theme.fg(BORDER_COLOR, `\u256d${horizontalRule}\u256e`);
  const content = lines.map((line) => {
    const padded = padCell(truncateToWidth(line, innerWidth, "", true), innerWidth);
    return `${sideBorder} ${padded} ${sideBorder}`;
  });
  const bottom = theme.fg(BORDER_COLOR, `\u2570${horizontalRule}\u256f`);
  return [top, ...content, bottom].map((line) => truncateToWidth(line, width, "", false));
}

export function listRow({ text, width, isSelected, theme }: ListRowOptions): string {
  const cell = padCell(truncateToWidth(text, width, TRUNCATION_MARK, true), width);
  return isSelected ? theme.bg(SELECTED_ROW_BACKGROUND, cell) : cell;
}

export function pageTitle(title: string, theme: SplitViewTheme): string {
  return theme.bold(theme.fg(THEME_ACCENT, `${ACTIVE_MARKER}${title}`));
}

function fillRows(lines: readonly string[], count: number, width: number): string[] {
  const filled = lines.slice(0, count).map((line) => padCell(truncateToWidth(line, width, "", true), width));
  const blankRows = Array.from({ length: count - filled.length }, () => padCell("", width));
  return [...filled, ...blankRows];
}

export function splitPanes({ list, detail, geometry, focus, theme }: SplitPanesOptions): string[] {
  const listRows = fillRows(list, geometry.listHeight, geometry.leftWidth);
  const detailRows = fillRows(detail, geometry.detailHeight, geometry.rightWidth);

  if (!geometry.twoPane) {
    const detailTitle = theme.bold(theme.fg(focus === "detail" ? THEME_ACCENT : THEME_MUTED, STACKED_DETAIL_TITLE));
    return [...listRows, detailTitle, ...detailRows];
  }
  const divider = theme.fg(focus === "detail" ? THEME_ACCENT : BORDER_COLOR, VERTICAL_RULE);
  return listRows.map((listRow, index) => {
    const detailRow = detailRows[index];
    return detailRow === undefined ? `${listRow} ${divider} ` : `${listRow} ${divider} ${detailRow}`;
  });
}

export function viewHeader(text: string, width: number, theme: Pick<SplitViewTheme, "fg">): string[] {
  return [truncateToWidth(text, width, "", true), theme.fg(BORDER_COLOR, HORIZONTAL_RULE.repeat(width))];
}
