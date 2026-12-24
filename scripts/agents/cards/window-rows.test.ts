import { describe, expect, test } from "bun:test";
import { emptyCell, filledCell } from "./usage-cards.test-double.ts";
import { buildUsageBar, formatResetCountdown } from "./window-rows.ts";

describe("buildUsageBar", () => {
  test("fills cells in proportion to the percent remaining", () => {
    expect(buildUsageBar(100, false)).toBe(filledCell.repeat(20));
    expect(buildUsageBar(97, false)).toBe(`${filledCell.repeat(19)}${emptyCell}`);
    expect(buildUsageBar(50, false)).toBe(`${filledCell.repeat(10)}${emptyCell.repeat(10)}`);
    expect(buildUsageBar(0, false)).toBe(emptyCell.repeat(20));
  });

  test("colors the bar green above 50 percent", () => {
    expect(buildUsageBar(51, true)).toContain(`\u001b[32m${filledCell}`);
  });

  test("colors the bar yellow from 21 to 50 percent", () => {
    expect(buildUsageBar(50, true)).toContain(`\u001b[33m${filledCell}`);
    expect(buildUsageBar(21, true)).toContain(`\u001b[33m${filledCell}`);
  });

  test("colors the bar red at 20 percent or below", () => {
    expect(buildUsageBar(20, true)).toContain(`\u001b[31m${filledCell}`);
  });

  test("fills one cell for a nonzero percent below the first cell threshold", () => {
    expect(buildUsageBar(1, false)).toBe(`${filledCell}${emptyCell.repeat(19)}`);
    expect(buildUsageBar(2, false)).toBe(`${filledCell}${emptyCell.repeat(19)}`);
  });

  test("colors a one or two percent bar red with its single filled cell", () => {
    expect(buildUsageBar(1, true)).toContain(`\u001b[31m${filledCell}`);
    expect(buildUsageBar(2, true)).toContain(`\u001b[31m${filledCell}`);
  });
});

const NOW = new Date("2026-10-25T12:00:00Z");

const formatAt = (resetsAt: string) => formatResetCountdown(resetsAt, NOW);

describe("formatResetCountdown", () => {
  test("shows days, hours, and minutes when a day or more remains", () => {
    expect(formatAt("2026-10-28T16:12:00Z")).toEqual({ state: "formatted", text: "resets in 3d 4h 12m" });
  });

  test("drops days under 24 hours", () => {
    expect(formatAt("2026-10-25T16:12:00Z")).toEqual({ state: "formatted", text: "resets in 4h 12m" });
    expect(formatAt("2026-10-26T11:59:00Z")).toEqual({ state: "formatted", text: "resets in 23h 59m" });
  });

  test("keeps the zero hour part at exactly 24 hours", () => {
    expect(formatAt("2026-10-26T12:00:00Z")).toEqual({ state: "formatted", text: "resets in 1d 0h 0m" });
  });

  test("drops hours under one hour and rounds down to whole minutes", () => {
    expect(formatAt("2026-10-25T12:12:30Z")).toEqual({ state: "formatted", text: "resets in 12m" });
  });

  test("reports zero minutes for a time under one minute away", () => {
    expect(formatAt("2026-10-25T12:00:59Z")).toEqual({ state: "formatted", text: "resets in 0m" });
  });

  test("reports zero minutes for a time already passed", () => {
    expect(formatAt("2026-10-25T11:00:00Z")).toEqual({ state: "formatted", text: "resets in 0m" });
  });

  test("rejects timestamps that are not ISO 8601 UTC datetimes", () => {
    expect(formatAt("not-a-date")).toEqual({ state: "invalid-timestamp" });
    expect(formatAt("2026-10-25T16:12:00+02:00")).toEqual({ state: "invalid-timestamp" });
  });
});
