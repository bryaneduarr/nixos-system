import { readFile, stat } from "node:fs/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createHarnessRenderers } from "../../tool-rendering/harness-renderers.ts";
import { splitLines, takeLinesWithinBudget, withLineNumbers } from "../../values/text-lines.ts";
import { READ_TOOL_NAME } from "../harness-tools.ts";
import { resolveToolPath, stripAtPrefix } from "../tool-paths.ts";
import { toTextToolResult } from "../tool-result.ts";
import {
  LARGE_FILE_BYTES,
  LARGE_FILE_LINES,
  type LoadedFile,
  MAX_READ_CHARS,
  ReadParamsSchema,
  type ReadRequest,
  STRUCTURE_HEAD_LINES,
  toReadSelection,
} from "./read-request.ts";
import { listSymbols, outlineFile, readLineRange, readSymbolSection } from "./read-symbols.ts";

const READ_TOOL_LABEL = "Read";

const READ_TOOL_DESCRIPTION = [
  "Read a bounded slice of a source file by path, line range, or symbol.",
  "Large broad reads return structure and symbols instead of the whole file.",
].join(" ");

const READ_TOOL_PROMPT_SNIPPET = "Read only the source needed for the current problem";

const READ_TOOL_GUIDELINES = [
  "Use read for the source required to understand the problem; it bounds large files automatically.",
] as const;

async function readFileSize(file: LoadedFile): Promise<number> {
  try {
    return (await stat(file.absolutePath)).size;
  } catch {
    return file.content.length;
  }
}

async function structureSection(file: LoadedFile): Promise<string> {
  const outline = await outlineFile(file.absolutePath);
  if (outline.found) return `Outline (ast-grep):\n${outline.text}`;

  const symbols = listSymbols(file.lines);
  return symbols.length > 0 ? `Symbols:\n${symbols.join("\n")}` : "Symbols:\nnone detected";
}

async function readAutomaticSelection(file: LoadedFile): Promise<string> {
  const total = file.lines.length;
  const size = await readFileSize(file);
  const isSmallFile = total <= LARGE_FILE_LINES && size <= LARGE_FILE_BYTES;
  if (isSmallFile) {
    return [`${file.displayPath} (${total} lines)`, withLineNumbers(file.lines, 1)].join("\n\n");
  }

  const head = takeLinesWithinBudget(file.lines.slice(0, STRUCTURE_HEAD_LINES), MAX_READ_CHARS);
  return [
    `${file.displayPath} (${total} lines, ${size} bytes) - large file, showing structure only`,
    await structureSection(file),
    `Head:\n${withLineNumbers(head, 1)}`,
    `[Use read with offset/limit or symbol=<name> to view a specific section.]`,
  ].join("\n\n");
}

function toLoadedFile(displayPath: string, absolutePath: string, content: string): LoadedFile {
  const lines = splitLines(content);
  return {
    displayPath,
    absolutePath,
    content,
    lines: content.endsWith("\n") ? lines.slice(0, -1) : lines,
  };
}

export async function readSource(request: ReadRequest): Promise<string> {
  const displayPath = stripAtPrefix(request.path);
  const absolutePath = resolveToolPath(request.cwd, request.path);

  let content: string;
  try {
    content = await readFile(absolutePath, "utf8");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `Unable to read ${displayPath}: ${message}`;
  }

  const file = toLoadedFile(displayPath, absolutePath, content);
  const { selection } = request;
  if (selection.kind === "symbol") return readSymbolSection(file, selection.symbol);
  if (selection.kind === "lines") return readLineRange(file, selection.startLine, selection.lineCount);
  return readAutomaticSelection(file);
}

export function registerReadTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: READ_TOOL_NAME,
    label: READ_TOOL_LABEL,
    description: READ_TOOL_DESCRIPTION,
    promptSnippet: READ_TOOL_PROMPT_SNIPPET,
    promptGuidelines: [...READ_TOOL_GUIDELINES],
    parameters: ReadParamsSchema,
    ...createHarnessRenderers(READ_TOOL_NAME),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const text = await readSource({
        cwd: ctx.cwd,
        path: params.path,
        selection: toReadSelection(params),
      });
      return toTextToolResult(text);
    },
  });
}
