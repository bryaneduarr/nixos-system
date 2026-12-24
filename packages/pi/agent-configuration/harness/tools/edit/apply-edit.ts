import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { splitLines } from "../../values/text-lines.ts";
import { isReadableFile, resolveToolPath, withPathLock } from "../tool-paths.ts";
import { addDiff, countLines, emptyDiff, formatDiffStats, replacementDiff } from "../tool-result.ts";
import type { CreateChange, DeleteChange, EditRequest, EditResult, MoveChange, ReplaceChange } from "./edit-request.ts";

const MAX_REPORTED_LINES = 5;

async function createFile(change: CreateChange, target: string): Promise<EditResult> {
  const alreadyExists = await isReadableFile(target);
  if (alreadyExists && !change.overwrite) {
    return {
      summary: `Create failed: ${change.path} already exists (set overwrite=true to replace).`,
      changed: false,
    };
  }
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, change.content, "utf8");
  return {
    summary: `Created:\n${change.path}\n\n${formatDiffStats({
      added: countLines(change.content),
      removed: 0,
    })}`,
    changed: true,
  };
}

async function deleteFile(change: DeleteChange, target: string): Promise<EditResult> {
  let content: string;
  try {
    content = await readFile(target, "utf8");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { summary: `Delete failed: ${message}`, changed: false };
  }
  await unlink(target);
  return {
    summary: `Deleted:\n${change.path}\n\n${formatDiffStats({
      added: 0,
      removed: countLines(content),
    })}`,
    changed: true,
  };
}

async function moveFile(cwd: string, change: MoveChange, target: string): Promise<EditResult> {
  const destination = resolveToolPath(cwd, change.destination);
  if (destination === target) {
    return { summary: "Move failed: source and destination are identical.", changed: false };
  }
  const destinationExists = await isReadableFile(destination);
  if (destinationExists && !change.overwrite) {
    return {
      summary: `Move failed: ${change.destination} already exists (set overwrite=true to replace).`,
      changed: false,
    };
  }
  try {
    await mkdir(dirname(destination), { recursive: true });
    await rename(target, destination);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { summary: `Move failed: ${message}`, changed: false };
  }
  return {
    summary: `Moved:\n${change.path} -> ${change.destination}`,
    changed: true,
  };
}

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = haystack.indexOf(needle, index + needle.length);
  }
  return count;
}

function findWhitespaceMismatchLines(content: string, oldText: string): number[] {
  const firstOldLine = splitLines(oldText)
    .map((line) => line.trim())
    .find((line) => line !== "");
  if (firstOldLine === undefined) return [];

  const lineNumbers: number[] = [];
  for (const [index, line] of splitLines(content).entries()) {
    if (line.trim() === firstOldLine) lineNumbers.push(index + 1);
    if (lineNumbers.length === MAX_REPORTED_LINES) break;
  }
  return lineNumbers;
}

function notFoundSummary(path: string, content: string, oldText: string): string {
  const candidateLines = findWhitespaceMismatchLines(content, oldText);
  const lineLabel = candidateLines.length === 1 ? "line" : "lines";
  const hint =
    candidateLines.length > 0
      ? `\n\nIgnoring whitespace, the first oldText line matches ${lineLabel} ${candidateLines.join(", ")}. Read them and copy their exact indentation.`
      : "";
  return `Replace failed: oldText not found in ${path}.${hint}\n\noldText:\n${oldText}`;
}

export async function replaceFile(change: ReplaceChange, target: string): Promise<EditResult> {
  if (change.edits.length === 0) {
    return { summary: "Replace failed: no edits provided.", changed: false };
  }

  let content: string;
  try {
    content = await readFile(target, "utf8");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { summary: `Replace failed: ${message}`, changed: false };
  }

  let nextContent = content;
  let stats = emptyDiff();
  for (const edit of change.edits) {
    const occurrences = countOccurrences(nextContent, edit.oldText);
    if (occurrences === 0) {
      return { summary: notFoundSummary(change.path, nextContent, edit.oldText), changed: false };
    }
    if (occurrences > 1 && !change.replaceAll) {
      return {
        summary: `Replace failed: oldText appears ${occurrences} times in ${change.path}. Provide more context or set replaceAll=true.`,
        changed: false,
      };
    }
    const replaced = change.replaceAll
      ? nextContent.split(edit.oldText).join(edit.newText)
      : nextContent.replace(edit.oldText, () => edit.newText);
    if (replaced === nextContent) {
      return {
        summary: `Replace failed: replacement produced no change in ${change.path}.`,
        changed: false,
      };
    }
    nextContent = replaced;
    stats = addDiff(stats, replacementDiff(edit.oldText, edit.newText));
  }

  await writeFile(target, nextContent, "utf8");
  return {
    summary: `Modified:\n${change.path}\n\n${formatDiffStats(stats)}`,
    changed: true,
  };
}

export async function editFile(request: EditRequest): Promise<EditResult> {
  const { cwd, change } = request;
  const target = resolveToolPath(cwd, change.path);

  return withPathLock(target, () => {
    if (change.op === "create") return createFile(change, target);
    if (change.op === "delete") return deleteFile(change, target);
    if (change.op === "move") return moveFile(cwd, change, target);
    return replaceFile(change, target);
  });
}
