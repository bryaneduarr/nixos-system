import { expect, test } from "bun:test";
import { Markdown, type MarkdownTheme, stripTerminalSequences } from "@earendil-works/pi-tui";
import { activityStore } from "../activity/activity-store.ts";
import { recordApiError } from "../activity/record-messages.ts";
import { previewTextLines, thinkingPreviewMarkdown } from "./box-renderers.ts";
import { presentAssistantMarkdown, transformTranscriptMarkdown } from "./transcript-markdown.ts";

const yellowBoldStart = "\x1b[38;2;249;226;175m\x1b[1m";
const longText = "original\n".repeat(30);
const keepText = (text: string): string => text;

const plainMarkdownTheme: MarkdownTheme = {
  heading: keepText,
  link: keepText,
  linkUrl: keepText,
  code: keepText,
  codeBlock: keepText,
  codeBlockBorder: keepText,
  quote: keepText,
  quoteBorder: keepText,
  hr: keepText,
  listBullet: keepText,
  bold: keepText,
  italic: keepText,
  strikethrough: keepText,
  underline: keepText,
};

function renderThroughPiMarkdown(thinking: string, width: number): string[] {
  const markdown = new Markdown(
    thinking,
    0,
    0,
    plainMarkdownTheme,
    { color: keepText },
    {
      transform: thinkingPreviewMarkdown,
    },
  );
  return markdown.render(width).map((line) => line.trimEnd());
}

test("bold text becomes bold yellow and loses its asterisks", () => {
  const presented = presentAssistantMarkdown("Fix **the bug** now");
  expect(presented).toContain(`${yellowBoldStart}the bug`);
  expect(stripTerminalSequences(presented)).toBe("Fix the bug now");
});

test("bold markers inside code spans and fences are left alone", () => {
  const markdown = "use `**raw**` here\n```\n**fenced**\n> [!NEXT] x\n```";
  expect(presentAssistantMarkdown(markdown)).toBe(markdown);
});

test("replies without bold text are unchanged, including callout syntax", () => {
  const markdown = "# Title\n\n- one\n- two\n\n> [!NEXT]\n> plain quote";
  expect(presentAssistantMarkdown(markdown)).toBe(markdown);
});

test("user prompts become previews and assistant replies stay unchanged", () => {
  const user = transformTranscriptMarkdown(longText, { messageType: "user", isStreaming: false, availableWidth: 80 });
  const assistant = transformTranscriptMarkdown(longText, {
    messageType: "assistant",
    isStreaming: true,
    availableWidth: 80,
  });

  expect(user).not.toBe(longText);
  expect(assistant).toBe(longText);
});

test("reply text that repeats a recorded API error is left to the error preview", () => {
  const errorMessage = "API Error: overloaded";
  const context = { messageType: "assistant" as const, isStreaming: false, availableWidth: 80 };
  activityStore.clear();
  recordApiError({ id: "api-error-test", message: errorMessage, cwd: "/tmp", occurredAt: 0 });

  expect(transformTranscriptMarkdown(errorMessage, context)).toBe("");
  expect(transformTranscriptMarkdown("A normal reply", context)).toBe("A normal reply");
  activityStore.clear();
});

test("thinking becomes a preview without a title for the transcript box to frame", () => {
  const thinking = transformTranscriptMarkdown(longText, {
    messageType: "assistant-thinking",
    isStreaming: false,
    availableWidth: 80,
  });

  expect(thinking).not.toContain("THINKING");
  expect(thinking).toContain("27 more lines");
});

test("thinking renders as a preview without its own title even when it contains Markdown and LaTeX syntax", () => {
  const thinking = [
    "# Plan with *stars*, _underscores_, `code` and [a link](https://example.com)",
    "",
    "- \\[display\\] and \\(inline\\) math, $dollars$, <div>html</div> & ~~strike~~",
    "| table | cell |",
    "-----",
    "a fifth line that stays hidden",
  ].join("\n");

  const rendered = renderThroughPiMarkdown(thinking, 60);
  expect(rendered).toEqual(previewTextLines(thinking, 60));
  expect(rendered).not.toContain("THINKING");
  expect(rendered.some((line) => /[\u256d\u2570\u250c\u2514\u2502]/.test(line))).toBe(false);
});

test("thinking preview reports the lines it hides", () => {
  const thinking = ["one", "two", "three", "four", "five"].join("\n");

  expect(renderThroughPiMarkdown(thinking, 40)).toContainEqual(expect.stringContaining("... 2 more lines"));
});
