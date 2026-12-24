import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import { NEWLINE_CHARACTER } from "./browser/prompt-rows.ts";

export const COLLECTION_BY_KEY: Readonly<Record<string, PromptCollectionName>> = { "1": "prompts", "2": "outputs" };

export const COLLECTION_LABEL: Readonly<Record<PromptCollectionName, string>> = {
  prompts: "Prompts",
  outputs: "Outputs",
};

export const COLLECTION_EMPTY_TEXT: Readonly<Record<PromptCollectionName, string>> = {
  prompts: "  No prompts or draft yet.",
  outputs: "  No agent outputs yet.",
};

export const PROMPT_BROWSER_KEY_HINT = "Tab focus  hjkl wb 0 $ gg G move  v V select  y yy copy  Esc close";
export const TURN_BROWSER_KEY_HINT = `Enter show turn  ${PROMPT_BROWSER_KEY_HINT}`;
const DRAFT_PROMPT_LABEL = "Draft";

export type PromptSelection =
  | { readonly kind: "read-only" }
  | { readonly kind: "choose-turn"; choose(turnsFromLatest: number): void };

type PromptTurn = { readonly kind: "turn"; readonly turnsFromLatest: number } | { readonly kind: "draft" };

export interface PromptItem {
  readonly text: string;
  readonly label: string;
  readonly turn: PromptTurn;
}

interface ChoosePromptTurnRequest {
  readonly selection: PromptSelection;
  readonly items: readonly PromptItem[];
  readonly selected: number;
  readonly done: () => void;
}

export type PromptCollectionName = "prompts" | "outputs";

export interface PromptCollections {
  readonly prompts: readonly PromptItem[];
  readonly outputs: readonly PromptItem[];
}

export function choosePromptTurn(request: ChoosePromptTurnRequest): boolean {
  const { selection, items, selected, done } = request;
  const item = items[selected];
  if (selection.kind !== "choose-turn" || item === undefined || item.turn.kind !== "turn") return false;
  done();
  selection.choose(item.turn.turnsFromLatest);
  return true;
}

function agentOutputText(entry: SessionEntry): string {
  if (entry.type !== "message" || entry.message.role !== "assistant") return "";
  return entry.message.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join(NEWLINE_CHARACTER);
}

function isUserEntry(entry: SessionEntry): boolean {
  return entry.type === "message" && entry.message.role === "user";
}

export function collectAgentOutputs(branch: readonly SessionEntry[]): PromptItem[] {
  const turnCount = branch.filter(isUserEntry).length;
  let turnsStarted = 0;
  const outputs = branch.flatMap((entry) => {
    if (isUserEntry(entry)) turnsStarted++;
    const text = agentOutputText(entry);
    if (!text.trim()) return [];
    const turnsFromLatest = Math.max(0, turnCount - Math.max(1, turnsStarted));
    return [{ text, turnsFromLatest }];
  });
  return outputs.reverse().map(
    (output, index): PromptItem => ({
      text: output.text,
      label: `${index + 1}.`,
      turn: { kind: "turn", turnsFromLatest: output.turnsFromLatest },
    }),
  );
}

function userPromptText(entry: SessionEntry): string {
  if (entry.type !== "message" || entry.message.role !== "user") return "";
  const content = entry.message.content;
  return typeof content === "string"
    ? content
    : content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join(NEWLINE_CHARACTER);
}

export function collectPrompts(branch: readonly SessionEntry[], draft: string): PromptItem[] {
  const userEntries = branch.filter(isUserEntry);
  const sentPrompts = userEntries
    .map((entry, index) => ({ text: userPromptText(entry), turnsFromLatest: userEntries.length - 1 - index }))
    .filter((prompt) => prompt.text !== "")
    .reverse()
    .map(
      (prompt, index): PromptItem => ({
        text: prompt.text,
        label: `${index + 1}.`,
        turn: { kind: "turn", turnsFromLatest: prompt.turnsFromLatest },
      }),
    );
  const draftPrompts: PromptItem[] =
    draft.length > 0 ? [{ text: draft, label: DRAFT_PROMPT_LABEL, turn: { kind: "draft" } }] : [];
  return [...draftPrompts, ...sentPrompts];
}
