import { isToolComment, scanFile } from "../comments/scan-file.ts";
import type { Comment } from "../comments/scanned-source.ts";

export interface SourceFile {
  readonly path: string;
  readonly text: string;
  readonly lines: readonly string[];
  readonly codeLines: readonly string[];
  readonly comments: readonly Comment[];
  readonly forbiddenComments: readonly Comment[];
}

export function createSourceFile(path: string, text: string): SourceFile {
  const { comments, code } = scanFile(path, text);
  return {
    path,
    text,
    lines: text.replace(/\n$/, "").split("\n"),
    codeLines: code.split("\n"),
    comments,
    forbiddenComments: comments.filter((comment) => !isToolComment(comment)),
  };
}

export function findLineNumber(text: string, offset: number): number {
  return text.slice(0, offset).split("\n").length;
}
