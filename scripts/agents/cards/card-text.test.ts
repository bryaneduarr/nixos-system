import { describe, expect, test } from "bun:test";
import { measureVisibleLength, sanitizeCardText, truncateText, wrapPlainText } from "./card-text.ts";

describe("sanitizeCardText", () => {
  test("replaces escape, carriage return, tab, NUL, DEL and C1 controls with one space each", () => {
    expect(sanitizeCardText("a\u001b[2Jb")).toBe("a [2Jb");
    expect(sanitizeCardText("a\rb\tc\u0000d\u007fe\u0085f\u009fg")).toBe("a b c d e f g");
  });

  test("collapses runs of whitespace and trims both ends", () => {
    expect(sanitizeCardText("  one \n\n two\t\t three  ")).toBe("one two three");
  });

  test("returns an empty string when only controls and whitespace remain", () => {
    expect(sanitizeCardText("\r\n\t\u001b")).toBe("");
  });

  test("keeps printable text, including non-ASCII letters and emoji", () => {
    expect(sanitizeCardText("café \u{1f642} ok")).toBe("café \u{1f642} ok");
  });
});

describe("truncateText", () => {
  test("returns text that fits unchanged", () => {
    expect(truncateText("Session", 7)).toBe("Session");
  });

  test("ends a truncated text with an ellipsis within the width", () => {
    expect(truncateText("Opus weekly", 8)).toBe("Opus we\u2026");
    expect(truncateText("abc", 1)).toBe("\u2026");
  });

  test("returns an empty string for width 0 or less", () => {
    expect(truncateText("Session", 0)).toBe("");
    expect(truncateText("Session", -3)).toBe("");
    expect(truncateText("", 0)).toBe("");
  });

  test("never splits a surrogate pair", () => {
    expect(truncateText("\u{1f642}\u{1f642}\u{1f642}", 2)).toBe("\u{1f642}\u2026");
  });
});

const longUrl = "https://example.com/a/very/long/path";

describe("wrapPlainText", () => {
  test("wraps words greedily within the width", () => {
    expect(wrapPlainText("one two three", 7)).toEqual(["one two", "three"]);
  });

  test("hard-splits a single word longer than the width into lines no wider than the width", () => {
    const lines = wrapPlainText(longUrl, 10);
    expect(lines.join("")).toBe(longUrl);
    expect(Math.max(...lines.map(measureVisibleLength))).toBeLessThanOrEqual(10);
  });

  test("uses one column per line when the width is 0 or less", () => {
    expect(wrapPlainText("abc", 0)).toEqual(["a", "b", "c"]);
    expect(wrapPlainText("ab cd", -2)).toEqual(["a", "b", "c", "d"]);
  });

  test("never splits a surrogate pair when hard-splitting", () => {
    expect(wrapPlainText("\u{1f642}\u{1f642}\u{1f642}", 2)).toEqual(["\u{1f642}\u{1f642}", "\u{1f642}"]);
  });

  test("returns no lines for empty text", () => {
    expect(wrapPlainText("", 10)).toEqual([]);
  });
});
