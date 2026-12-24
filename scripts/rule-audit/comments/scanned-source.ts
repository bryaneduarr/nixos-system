export interface Comment {
  readonly start: number;
  readonly text: string;
}

export interface ScannedSource {
  readonly comments: readonly Comment[];
  readonly code: string;
}

export interface ScanRecord {
  readonly addComment: (start: number, end: number) => void;
  readonly blankText: (start: number, end: number) => void;
  readonly addEmbeddedComments: (offset: number, comments: readonly Comment[]) => void;
  readonly finish: () => ScannedSource;
}

export type ScanSource = (text: string) => ScannedSource;

export function createScanRecord(text: string): ScanRecord {
  const comments: Comment[] = [];
  const codeParts: string[] = [];
  let copiedUntil = 0;

  const blankText = (start: number, end: number): void => {
    if (end <= copiedUntil) return;
    const blankStart = Math.max(start, copiedUntil);
    codeParts.push(text.slice(copiedUntil, blankStart), text.slice(blankStart, end).replace(/[^\n]/g, " "));
    copiedUntil = Math.min(end, text.length);
  };

  return {
    addComment: (start, end) => {
      comments.push({ start, text: text.slice(start, end) });
      blankText(start, end);
    },
    blankText,
    addEmbeddedComments: (offset, embedded) => {
      for (const comment of embedded) comments.push({ start: offset + comment.start, text: comment.text });
    },
    finish: () => ({ comments, code: codeParts.join("") + text.slice(copiedUntil) }),
  };
}

export function findEnd(text: string, terminator: string, from: number): number {
  const found = text.indexOf(terminator, from);
  return found === -1 ? text.length : found + terminator.length;
}

export function findLineEnd(text: string, from: number): number {
  const found = text.indexOf("\n", from);
  return found === -1 ? text.length : found;
}

export function skipEscapedText(text: string, start: number, quote: string): number {
  let index = start + 1;
  while (index < text.length && text[index] !== quote) index += text[index] === "\\" ? 2 : 1;
  return Math.min(index + 1, text.length);
}
