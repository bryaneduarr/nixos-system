import type { MarkdownTransformContext } from "@earendil-works/pi-coding-agent";
import { getTerminalColorMode, parseColor, styleText } from "@earendil-works/pi-tui";
import { isRecordedApiErrorText } from "../activity/parsing/assistant-content.ts";
import { previewPrompt } from "../prompts/view-prompt.ts";
import { thinkingPreviewMarkdown } from "./box-renderers.ts";

const INLINE_CODE_PATTERN = /(`+[^`\n]*`+)/;
const BOLD_PATTERN = /\*\*(\S(?:[^*\n]*\S)?)\*\*/g;
const CODE_SPAN_PARITY = 1;
const FENCE_PATTERN = /^\s{0,3}(?:```|~~~)/;
const BOLD_TEXT_COLOR = "#f9e2af";

function highlightBoldText(prose: string): string {
  const mode = getTerminalColorMode();
  const boldStyle = { fg: parseColor(BOLD_TEXT_COLOR), bold: true };
  return prose
    .split(INLINE_CODE_PATTERN)
    .map((part, index) =>
      index % 2 === CODE_SPAN_PARITY
        ? part
        : part.replace(BOLD_PATTERN, (_match, text: string) => styleText(text, boldStyle, mode)),
    )
    .join("");
}

function mapMarkdownProse(markdown: string, transformProse: (prose: string) => string): string {
  const segments: string[] = [];
  let proseLines: string[] = [];
  let isInsideFence = false;

  for (const line of markdown.split("\n")) {
    const isFenceLine = FENCE_PATTERN.test(line);
    if (isFenceLine || isInsideFence) {
      if (proseLines.length > 0) segments.push(transformProse(proseLines.join("\n")));
      proseLines = [];
      segments.push(line);
    } else {
      proseLines.push(line);
    }
    if (isFenceLine) isInsideFence = !isInsideFence;
  }
  if (proseLines.length > 0) segments.push(transformProse(proseLines.join("\n")));

  return segments.join("\n");
}

export function presentAssistantMarkdown(markdown: string): string {
  return mapMarkdownProse(markdown, highlightBoldText);
}

export function transformTranscriptMarkdown(markdown: string, context: MarkdownTransformContext): string {
  switch (context.messageType) {
    case "user":
      return previewPrompt(markdown, context.availableWidth);
    case "assistant-thinking":
      return thinkingPreviewMarkdown(markdown, context.availableWidth);
    case "assistant":
      return isRecordedApiErrorText(markdown) ? "" : presentAssistantMarkdown(markdown);
    case "custom":
    case "summary":
    case "changelog":
      return markdown;
    default: {
      const unhandledMessageType: never = context.messageType;
      return unhandledMessageType;
    }
  }
}
