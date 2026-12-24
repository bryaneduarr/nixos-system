import { expect, test } from "bun:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import { createPromptNavigation } from "./prompt-navigation.ts";
import { cursorRow, moveVertical, wrapPrompt } from "./prompt-rows.ts";

test("wrapping retains source indexes for combining marks, emoji, tabs and newlines", () => {
  const navigation = createPromptNavigation("a\u754ce\u0301\u{1f469}\u200d\u{1f4bb}\t\r\nb");
  for (const width of [1, 2, 3, 12]) {
    const rows = wrapPrompt(navigation.units, width);
    expect(rows.flat().map((cell) => cell.index)).toEqual(navigation.units.map((_, index) => index));
    for (const row of rows) expect(visibleWidth(row.map((cell) => cell.text).join(""))).toBeLessThanOrEqual(width);
    navigation.move(0);
    moveVertical(navigation, rows, 1);
    expect(cursorRow(rows, navigation.cursor)).toBe(1);
  }
});

test("reverse character and line ranges include both endpoints", () => {
  const navigation = createPromptNavigation("a\u{1f642}\nb\u754c\nc");
  navigation.move(4);
  navigation.toggleSelection("character");
  navigation.move(1);
  expect(navigation.selectedText()).toEqual({ found: true, text: "\u{1f642}\nb\u754c" });
  navigation.toggleSelection("line");
  expect(navigation.selectedText()).toEqual({ found: true, text: "a\u{1f642}\nb\u754c\n" });
});
