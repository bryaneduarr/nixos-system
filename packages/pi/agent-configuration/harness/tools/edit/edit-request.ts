import { type Static, Type } from "typebox";
import { Value } from "typebox/value";

const EDIT_OPERATIONS = ["replace", "create", "delete", "move"] as const;

export const EditParamsSchema = Type.Object({
  op: Type.Enum(EDIT_OPERATIONS, {
    type: "string",
    description:
      "replace edits an existing file, create writes a new file, delete removes a file, move renames or relocates a file.",
  }),
  path: Type.Optional(Type.String({ description: "Target file. Required for replace, create, delete, move." })),
  oldText: Type.Optional(Type.String({ description: "Exact text to replace for op=replace." })),
  newText: Type.Optional(Type.String({ description: "Replacement text for op=replace." })),
  edits: Type.Optional(
    Type.Array(
      Type.Object({
        oldText: Type.String(),
        newText: Type.String(),
      }),
      { description: "Batch of exact replacements applied in order for op=replace." },
    ),
  ),
  replaceAll: Type.Optional(
    Type.Boolean({
      description: "Allow replacing every occurrence of oldText. Defaults to false.",
    }),
  ),
  content: Type.Optional(Type.String({ description: "File contents for op=create." })),
  overwrite: Type.Optional(Type.Boolean({ description: "Allow overwriting an existing file." })),
  from: Type.Optional(Type.String({ description: "Source path for op=move (alias of path)." })),
  to: Type.Optional(Type.String({ description: "Destination path for op=move." })),
});

const RawEditArgumentsSchema = Type.Object({
  ...EditParamsSchema.properties,
  op: Type.Optional(Type.String()),
});

const EMPTY_REPLACEMENT_TEXT = "";
const EMPTY_FILE_CONTENT = "";
const OPERATION_WORD_PATTERN = new RegExp(`\\b(${EDIT_OPERATIONS.join("|")})\\b`);

export interface CreateChange {
  readonly op: "create";
  readonly path: string;
  readonly content: string;
  readonly overwrite: boolean;
}

export interface DeleteChange {
  readonly op: "delete";
  readonly path: string;
}

interface TextEdit {
  readonly oldText: string;
  readonly newText: string;
}

export interface ReplaceChange {
  readonly op: "replace";
  readonly path: string;
  readonly edits: readonly TextEdit[];
  readonly replaceAll: boolean;
}

export interface MoveChange {
  readonly op: "move";
  readonly path: string;
  readonly destination: string;
  readonly overwrite: boolean;
}

type EditChange = ReplaceChange | CreateChange | DeleteChange | MoveChange;

type EditOperation = (typeof EDIT_OPERATIONS)[number];

export type EditParameters = Static<typeof EditParamsSchema>;

export interface EditRequest {
  readonly cwd: string;
  readonly change: EditChange;
}

type EditRequestValidation =
  | { readonly valid: true; readonly request: EditRequest }
  | { readonly valid: false; readonly summary: string };

export interface EditResult {
  readonly summary: string;
  readonly changed: boolean;
}

function isEditOperation(text: string): text is EditOperation {
  return EDIT_OPERATIONS.some((operation) => operation === text);
}

function namedOperation(rawOperation: string): EditOperation | "unknown" {
  const match = OPERATION_WORD_PATTERN.exec(rawOperation);
  if (!match) return "unknown";
  const [, word] = match;
  return word !== undefined && isEditOperation(word) ? word : "unknown";
}

function inferredOperation(rawArguments: Omit<EditParameters, "op">): EditOperation | "unknown" {
  if (rawArguments.to !== undefined) return "move";
  if (rawArguments.edits !== undefined || rawArguments.oldText !== undefined) return "replace";
  if (rawArguments.content !== undefined) return "create";
  return "unknown";
}

export function prepareEditArguments(rawArguments: unknown): EditParameters {
  if (!Value.Check(RawEditArgumentsSchema, rawArguments)) {
    throw new Error("edit expects { op, path, ... } with string fields; see the tool schema.");
  }
  const { op: rawOperation, ...fields } = rawArguments;
  if (rawOperation !== undefined && isEditOperation(rawOperation)) return { ...fields, op: rawOperation };

  const named = rawOperation === undefined ? "unknown" : namedOperation(rawOperation);
  const operation = named === "unknown" ? inferredOperation(fields) : named;
  if (operation === "unknown") {
    throw new Error("edit requires 'op': one of replace, create, delete, move.");
  }

  return { ...fields, op: operation };
}

function replacementText(params: EditParameters): string {
  return params.newText === undefined ? EMPTY_REPLACEMENT_TEXT : params.newText;
}

function newFileContent(params: EditParameters): string {
  return params.content === undefined ? EMPTY_FILE_CONTENT : params.content;
}

function replaceEdits(params: EditParameters): readonly TextEdit[] {
  if (params.edits && params.edits.length > 0) return params.edits;
  if (params.oldText !== undefined) return [{ oldText: params.oldText, newText: replacementText(params) }];
  return [];
}

export function toEditRequest(cwd: string, params: EditParameters): EditRequestValidation {
  const path = params.path ?? params.from;
  const overwrite = params.overwrite === true;
  if (!path) {
    return { valid: false, summary: "edit failed: 'path' is required." };
  }
  if (params.op === "replace") {
    return {
      valid: true,
      request: {
        cwd,
        change: { op: "replace", path, edits: replaceEdits(params), replaceAll: params.replaceAll === true },
      },
    };
  }
  if (params.op === "create") {
    return {
      valid: true,
      request: { cwd, change: { op: "create", path, content: newFileContent(params), overwrite } },
    };
  }
  if (params.op === "delete") {
    return { valid: true, request: { cwd, change: { op: "delete", path } } };
  }
  if (!params.to) {
    return { valid: false, summary: "Move failed: 'to' is required." };
  }
  return {
    valid: true,
    request: { cwd, change: { op: "move", path, destination: params.to, overwrite } },
  };
}
