import { expect, test } from "bun:test";
import { MAX_PREVIEW_CHARS, MAX_PREVIEW_LINES, previewText } from "./text-lines.ts";

test("text within both limits is shown whole", () => {
  const text = Array.from({ length: MAX_PREVIEW_LINES }, (_, index) => String(index)).join("\n");
  expect(previewText(text)).toEqual({ text, truncated: false });
});

test("a preview of long lines keeps the start and the end", () => {
  const preview = previewText(`start${"x".repeat(MAX_PREVIEW_CHARS * 2)}end`);
  expect(preview.truncated).toBe(true);
  expect(preview.text).toStartWith("start");
  expect(preview.text).toEndWith("end");
  expect(preview.text).toContain(`... ${MAX_PREVIEW_CHARS + 8} characters omitted ...`);
});
