import {
  type MessageProviderUsage,
  type MessageUsageStatus,
  type OkProviderUsage,
  PROVIDER_DISPLAY_NAMES,
  type ProviderId,
  type ProviderUsage,
} from "../providers/provider-usage.ts";
import {
  DIM_SGR,
  padVisibleText,
  paintText,
  SPACE,
  sanitizeCardText,
  truncateText,
  wrapPlainText,
} from "./card-text.ts";
import { buildWindowRows, type CardRenderOptions } from "./window-rows.ts";

export const MIN_CARD_WIDTH = 40;
const CARD_PADDING_WIDTH = 2;
const CARD_BORDER_WIDTH = 2;

const CARD_TOP_LEFT = "\u256d";
const CARD_TOP_RIGHT = "\u256e";
const CARD_BOTTOM_LEFT = "\u2570";
const CARD_BOTTOM_RIGHT = "\u256f";
const CARD_HORIZONTAL = "\u2500";
const CARD_VERTICAL = "\u2502";

export const PROVIDER_ACCENT_SGR: Readonly<Record<ProviderId, string>> = {
  claude: "38;5;208",
  opencode: "38;5;135",
};

export const MESSAGE_STATUS_SGR: Readonly<Record<MessageUsageStatus, string>> = {
  "not-signed-in": DIM_SGR,
  "login-expired": "33",
  error: "31",
};

const MESSAGE_STATUS_WORDS: Readonly<Record<MessageUsageStatus, string>> = {
  "not-signed-in": "not signed in",
  "login-expired": "login expired",
  error: "error",
};

interface RenderUsageCardsInput {
  readonly usages: readonly ProviderUsage[];
  readonly now: Date;
  readonly colorEnabled: boolean;
  readonly width: number;
}

interface CardContent {
  readonly title: string;
  readonly bodyLines: readonly string[];
}

function buildOkContent(usage: OkProviderUsage, options: CardRenderOptions): CardContent {
  const displayName = PROVIDER_DISPLAY_NAMES[usage.provider];
  const planName = usage.plan.state === "reported" ? sanitizeCardText(usage.plan.name) : "";
  return {
    title: planName === "" ? displayName : `${displayName}  ${planName}`,
    bodyLines: usage.windows.length > 0 ? buildWindowRows(usage.windows, options) : ["no limits reported"],
  };
}

function buildMessageContent(usage: MessageProviderUsage, options: CardRenderOptions): CardContent {
  const statusLine = paintText({
    text: MESSAGE_STATUS_WORDS[usage.status],
    sgr: MESSAGE_STATUS_SGR[usage.status],
    colorEnabled: options.colorEnabled,
  });
  return {
    title: PROVIDER_DISPLAY_NAMES[usage.provider],
    bodyLines: [statusLine, ...wrapPlainText(sanitizeCardText(usage.message), options.innerWidth)],
  };
}

function drawCard(usage: ProviderUsage, options: CardRenderOptions): string {
  const { colorEnabled, innerWidth } = options;
  const { title, bodyLines } =
    usage.status === "ok" ? buildOkContent(usage, options) : buildMessageContent(usage, options);
  const paintAccent = (text: string): string =>
    paintText({ text, sgr: PROVIDER_ACCENT_SGR[usage.provider], colorEnabled });
  const horizontalRule = CARD_HORIZONTAL.repeat(innerWidth + CARD_PADDING_WIDTH);
  const sideBorder = paintAccent(CARD_VERTICAL);
  const contentLines = [paintAccent(truncateText(title, innerWidth)), "", ...bodyLines];
  return [
    paintAccent(`${CARD_TOP_LEFT}${horizontalRule}${CARD_TOP_RIGHT}`),
    ...contentLines.map((line) => `${sideBorder}${SPACE}${padVisibleText(line, innerWidth)}${SPACE}${sideBorder}`),
    paintAccent(`${CARD_BOTTOM_LEFT}${horizontalRule}${CARD_BOTTOM_RIGHT}`),
  ].join("\n");
}

export function renderUsageCards({ usages, now, colorEnabled, width }: RenderUsageCardsInput): string {
  const innerWidth = Math.max(MIN_CARD_WIDTH, width) - CARD_BORDER_WIDTH - CARD_PADDING_WIDTH;
  return usages.map((usage) => drawCard(usage, { colorEnabled, innerWidth, now })).join("\n\n");
}
