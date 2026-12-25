import { describe, expect, test } from "bun:test";
import type { ProviderUsage } from "../providers/provider-usage.ts";
import { ANSI_ESCAPE, ANSI_RESET_SEQUENCE, ANSI_SGR_PATTERN, DIM_SGR, measureVisibleLength } from "./card-text.ts";
import {
  boxCard,
  claudeUsage,
  emptyCell,
  emptyUsage,
  filledCell,
  minInnerWidth,
  notSignedInUsage,
  now,
  renderPlain,
  unplannedClaudeUsage,
  wideInnerWidth,
  wideWidth,
} from "./usage-cards.test-double.ts";
import { MESSAGE_STATUS_SGR, MIN_CARD_WIDTH, PROVIDER_ACCENT_SGR, renderUsageCards } from "./usage-cards.ts";
import { BAR_LEVEL_SGR } from "./window-rows.ts";

const narrowClaudeUsage: ProviderUsage = {
  status: "ok",
  provider: "claude",
  plan: { state: "reported", name: "max" },
  windows: [{ label: "Opus weekly", percentRemaining: 97, resetsAt: "2026-10-28T16:12:00Z" }],
};

const longMessageUsage: ProviderUsage = {
  status: "error",
  provider: "claude",
  message: "Claude usage could not be fetched because the usage endpoint was unreachable.",
};

describe("renderUsageCards widths", () => {
  test("clamps narrow widths to the minimum card width", () => {
    expect(renderPlain([unplannedClaudeUsage], 20)).toBe(renderPlain([unplannedClaudeUsage], MIN_CARD_WIDTH));
  });

  test("moves the countdown below the bar and truncates long labels when the row does not fit", () => {
    const labelAndBar = `Opus we\u2026  ${filledCell.repeat(19)}${emptyCell}   97%`;
    const countdownLine = `${" ".repeat(10)}resets in 3d 4h 12m`;
    expect(renderPlain([narrowClaudeUsage], MIN_CARD_WIDTH)).toBe(
      boxCard(["Claude Code  max", "", labelAndBar, countdownLine], minInnerWidth),
    );
  });

  test("wraps long messages inside the card", () => {
    expect(renderPlain([longMessageUsage], MIN_CARD_WIDTH)).toBe(
      boxCard(
        [
          "Claude Code",
          "",
          "error",
          "Claude usage could not be fetched",
          "because the usage endpoint was",
          "unreachable.",
        ],
        minInnerWidth,
      ),
    );
  });

  test("draws every line of every card at the same visible width", () => {
    const usages = [claudeUsage, unplannedClaudeUsage, notSignedInUsage, emptyUsage];
    for (const width of [MIN_CARD_WIDTH, wideWidth]) {
      for (const colorEnabled of [false, true]) {
        const output = renderUsageCards({ usages, now, colorEnabled, width });
        const lines = output.split("\n").filter((line) => line !== "");
        expect([...new Set(lines.map(measureVisibleLength))]).toEqual([width]);
      }
    }
  });
});

const hostileLabelUsage: ProviderUsage = {
  status: "ok",
  provider: "claude",
  plan: { state: "unreported" },
  windows: [{ label: "Ses\u001b[2J\rsion\u{1f642}", percentRemaining: 97, resetsAt: "2026-10-28T16:12:00Z" }],
};

const hostilePlanUsage: ProviderUsage = {
  status: "ok",
  provider: "claude",
  plan: { state: "reported", name: "ma\u001b[31mx\r" },
  windows: [{ label: "Monthly", percentRemaining: 80, resetsAt: "2026-10-28T16:12:00Z" }],
};

const blankPlanUsage: ProviderUsage = {
  status: "ok",
  provider: "claude",
  plan: { state: "reported", name: "\u001b\r" },
  windows: [],
};

const hostileMessageUsage: ProviderUsage = {
  status: "error",
  provider: "opencode",
  message: "Run\u001b[2J example\r\n\tagain",
};

const blankMessageUsage: ProviderUsage = {
  status: "error",
  provider: "opencode",
  message: "\r\n\t\u001b",
};

const hostileUsages: readonly ProviderUsage[] = [
  hostileLabelUsage,
  hostilePlanUsage,
  hostileMessageUsage,
  blankMessageUsage,
];

describe("renderUsageCards with hostile provider text", () => {
  test("keeps escapes and carriage returns out of labels, plan names and messages without color", () => {
    const output = renderPlain(hostileUsages);
    expect(output).not.toContain("\u001b");
    expect(output).not.toContain("\u001b[2J");
    expect(output).not.toContain("\r");
    expect(output).not.toContain("\t");
  });

  test("shows printable remnants in place of each control character", () => {
    expect(renderPlain([hostileLabelUsage])).toContain("Ses [2J sion\u{1f642}");
    expect(renderPlain([hostilePlanUsage])).toContain("Claude Code  ma [31mx");
    expect(renderPlain([hostileMessageUsage])).toContain("Run [2J example again");
  });

  test("omits the plan from the title when its name is blank after sanitizing", () => {
    expect(renderPlain([blankPlanUsage])).toBe(boxCard(["Claude Code", "", "no limits reported"], wideInnerWidth));
  });

  test("shows only the status word when the message is blank after sanitizing", () => {
    expect(renderPlain([blankMessageUsage], MIN_CARD_WIDTH)).toBe(boxCard(["OpenCode Go", "", "error"], minInnerWidth));
  });

  test("draws hostile text cards with one visible width per line", () => {
    for (const width of [MIN_CARD_WIDTH, wideWidth]) {
      for (const colorEnabled of [false, true]) {
        const output = renderUsageCards({ usages: hostileUsages, now, colorEnabled, width });
        const lines = output.split("\n").filter((line) => line !== "");
        expect([...new Set(lines.map(measureVisibleLength))]).toEqual([width]);
      }
    }
  });

  test("writes only the renderer's own SGR codes when color is enabled", () => {
    const output = renderUsageCards({ usages: hostileUsages, now, colorEnabled: true, width: wideWidth });
    const rendererSgrCodes = [
      ...Object.values(PROVIDER_ACCENT_SGR),
      ...Object.values(BAR_LEVEL_SGR),
      ...Object.values(MESSAGE_STATUS_SGR),
      DIM_SGR,
    ];
    const knownEscapes = [ANSI_RESET_SEQUENCE, ...rendererSgrCodes.map((sgr) => `${ANSI_ESCAPE}[${sgr}m`)];
    const writtenEscapes = Array.from(output.matchAll(ANSI_SGR_PATTERN), (match) => match[0]);
    expect(output.replace(ANSI_SGR_PATTERN, "")).not.toContain(ANSI_ESCAPE);
    expect(writtenEscapes.filter((sequence) => !knownEscapes.includes(sequence))).toEqual([]);
  });
});
