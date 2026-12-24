import { matchesKey, type TuiMouseEvent, type TuiMouseEventResult, visibleWidth } from "@earendil-works/pi-tui";
import { formatFooterLink } from "../../split-view/split-view-frame.ts";
import { PANE_DIVIDER_WIDTH } from "../../split-view/split-view-layout.ts";
import {
  KEY_CTRL_C,
  KEY_DOWN,
  KEY_ENTER,
  KEY_ESCAPE,
  KEY_G,
  KEY_H,
  KEY_J,
  KEY_K,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_TAB,
  KEY_UP,
} from "../../split-view/terminal-keys.ts";
import { ACTIVE_MARKER } from "../../values/text-lines.ts";
import { BODY_TOP_ROW, SUBAGENT_LIST_TOP_ROW } from "../lists/inspector-pages.ts";
import { rowKey } from "../lists/inspector-rows.ts";
import { FOOTER_LINKS } from "../render-inspector.ts";
import type { InspectorInput } from "./inspector-input.ts";

const HANDLED: TuiMouseEventResult = { handled: true, focus: true };
const FOOTER_LEFT_INSET = 2;
const FOOTER_LINK_GAP = 2;

function handleHorizontalKey(data: string, inspector: InspectorInput): void {
  const isLeftKey = matchesKey(data, KEY_LEFT) || data === KEY_H;
  const direction = isLeftKey ? "left" : "right";
  if (inspector.page === "subagents" && direction === "right") {
    inspector.openSubagent();
    return;
  }
  const isLeavingSubagent = inspector.page === "subagent" && direction === "left" && inspector.focus === "list";
  if (isLeavingSubagent) {
    inspector.switchPage("subagents");
    return;
  }
  if (inspector.page === "tools" && inspector.collapse(direction)) return;
  inspector.switchFocus();
}

function handleMovementKey(data: string, inspector: InspectorInput): void {
  const halfPage = Math.max(1, Math.floor(inspector.pageSize() / 2));
  if (matchesKey(data, "pageDown")) {
    inspector.step(inspector.pageSize());
  } else if (matchesKey(data, "pageUp")) {
    inspector.step(-inspector.pageSize());
  } else if (matchesKey(data, "ctrl+d")) {
    inspector.step(halfPage);
  } else if (matchesKey(data, "ctrl+u")) {
    inspector.step(-halfPage);
  } else if (matchesKey(data, KEY_DOWN) || data === KEY_J) {
    inspector.step(1);
  } else if (matchesKey(data, KEY_UP) || data === KEY_K) {
    inspector.step(-1);
  } else if (data === KEY_G) {
    inspector.jump("start");
  } else if (data === "G") {
    inspector.jump("end");
  }
}

export function handleInspectorKey(data: string, inspector: InspectorInput): void {
  const isCloseKey = matchesKey(data, KEY_ESCAPE) || matchesKey(data, KEY_CTRL_C) || data === "q";
  if (isCloseKey) {
    inspector.close();
    return;
  }
  const destinationLink = FOOTER_LINKS.find((link) => link.key === data);
  if (destinationLink) {
    inspector.switchPage(destinationLink.page);
    return;
  }
  if (matchesKey(data, KEY_TAB)) {
    inspector.switchFocus();
    return;
  }
  const canOpenSubagent = inspector.page === "subagents" || inspector.page === "tools";
  if (matchesKey(data, KEY_ENTER) && canOpenSubagent) {
    inspector.openSubagent();
    return;
  }
  const isArrowKey = matchesKey(data, KEY_LEFT) || matchesKey(data, KEY_RIGHT);
  const isVimKey = data === KEY_H || data === "l";
  const isHorizontalKey = isArrowKey || isVimKey;
  if (isHorizontalKey) {
    handleHorizontalKey(data, inspector);
    return;
  }
  if (data === "c") {
    inspector.copy();
    return;
  }
  if (data === "a") {
    inspector.toggleArtifact();
    return;
  }
  handleMovementKey(data, inspector);
}

function handleFooterClick(event: TuiMouseEvent, inspector: InspectorInput): boolean {
  if (event.y !== inspector.footerY) return false;
  let linkLeft = FOOTER_LEFT_INSET;
  for (const link of FOOTER_LINKS) {
    const linkWidth = visibleWidth(formatFooterLink(link, ACTIVE_MARKER));
    const isOnLink = event.x >= linkLeft && event.x < linkLeft + linkWidth;
    if (isOnLink) {
      inspector.switchPage(link.page);
      return true;
    }
    linkLeft += linkWidth + FOOTER_LINK_GAP;
  }
  return false;
}

function handleSubagentRowClick(event: TuiMouseEvent, inspector: InspectorInput): boolean {
  const isSubagentRowLine =
    inspector.page === "subagents" && event.y >= SUBAGENT_LIST_TOP_ROW && event.y < inspector.footerY;
  if (!isSubagentRowLine) return false;
  const row = inspector.subagentEntries()[inspector.subagentScroll + event.y - SUBAGENT_LIST_TOP_ROW];
  if (!row) return false;
  inspector.selectSubagent(row.id);
  return true;
}

function handleToolRowClick(event: TuiMouseEvent, inspector: InspectorInput): boolean {
  const layoutState = inspector.layout;
  if (layoutState.kind === "none") return false;
  const layout = layoutState.layout;
  const rowOffset = event.y - BODY_TOP_ROW;
  const isOutsideBody = rowOffset < 0 || rowOffset >= layout.bodyHeight;
  if (isOutsideBody) return false;

  const isInDetailPane = layout.twoPane
    ? event.x >= layout.leftWidth + PANE_DIVIDER_WIDTH
    : rowOffset >= layout.listHeight;
  if (isInDetailPane) {
    inspector.focusDetail();
    return true;
  }
  if (rowOffset >= layout.listHeight) return false;

  const row = layout.rows[inspector.listScroll + rowOffset];
  if (!row) return false;
  inspector.select(rowKey(row));
  return true;
}

export function handleInspectorMouse(event: TuiMouseEvent, inspector: InspectorInput): TuiMouseEventResult | undefined {
  if (event.type !== "click" || event.button !== "left") return undefined;

  const isHandled =
    handleFooterClick(event, inspector) ||
    handleSubagentRowClick(event, inspector) ||
    handleToolRowClick(event, inspector);
  return isHandled ? HANDLED : undefined;
}
