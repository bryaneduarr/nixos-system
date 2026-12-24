import { type Static, Type } from "typebox";
import { Value } from "typebox/value";

const TextContentSchema = Type.Object({
  type: Type.Literal("text"),
  text: Type.String(),
});

type TextContent = Static<typeof TextContentSchema>;

interface DiffStats {
  readonly added: number;
  readonly removed: number;
}

export function extractText(content: readonly unknown[]): string {
  return content
    .filter((block): block is TextContent => Value.Check(TextContentSchema, block))
    .map((block) => block.text)
    .join("\n")
    .trim();
}

export function toTextToolResult(text: string) {
  return { content: [{ type: "text" as const, text }], details: {} };
}

export function addDiff(a: DiffStats, b: DiffStats): DiffStats {
  return { added: a.added + b.added, removed: a.removed + b.removed };
}

export function countLines(text: string): number {
  if (text.length === 0) return 0;
  return text.split(/\r?\n/).length;
}

export function emptyDiff(): DiffStats {
  return { added: 0, removed: 0 };
}

export function formatDiffStats(stats: DiffStats): string {
  return `+${stats.added} -${stats.removed}`;
}

export function replacementDiff(oldText: string, newText: string): DiffStats {
  if (oldText === newText) return emptyDiff();
  return { added: countLines(newText), removed: countLines(oldText) };
}
