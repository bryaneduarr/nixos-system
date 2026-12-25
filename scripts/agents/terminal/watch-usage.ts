import { QUIT_KEY } from "./quit-listener.ts";
import {
  buildInPlaceReplacement,
  countPhysicalRows,
  HIDE_CURSOR_SEQUENCE,
  SHOW_CURSOR_SEQUENCE,
  showSpinnerWhileWaiting,
  type TerminalStream,
} from "./terminal-output.ts";

export const REFRESH_SECONDS = 60;
const REFRESH_MILLISECONDS = REFRESH_SECONDS * 1000;

export const WATCH_FOOTER_TEXT = `refreshes every ${REFRESH_SECONDS}s, ${QUIT_KEY} to quit`;
export const WATCH_FAILED_FOOTER_TEXT = `last refresh failed, retrying in ${REFRESH_SECONDS}s, ${QUIT_KEY} to quit`;

export interface WatchUsageInput {
  readonly loadCards: () => Promise<string>;
  readonly stdout: TerminalStream;
  readonly stderr: TerminalStream;
  readonly wait: (milliseconds: number) => Promise<void>;
  readonly quitRequested: Promise<void>;
  readonly footerLine: string;
  readonly failedFooterLine: string;
}

type QuitOutcome = { readonly state: "quit" };
type CardsLoad = { readonly state: "loaded"; readonly cards: string } | { readonly state: "failed" };
type RefreshPause = { readonly state: "elapsed" };

export async function watchUsage(input: WatchUsageInput): Promise<void> {
  input.stdout.write(HIDE_CURSOR_SEQUENCE);
  try {
    await refreshUntilQuit(input);
  } finally {
    input.stdout.write(SHOW_CURSOR_SEQUENCE);
  }
}

async function refreshUntilQuit(input: WatchUsageInput): Promise<void> {
  const quitOutcome = input.quitRequested.then((): QuitOutcome => ({ state: "quit" }));
  let previousFrame = "";
  let cardsAboveFooter = "";
  for (;;) {
    const loading = Promise.race([loadCards(input), quitOutcome]);
    const load = await (cardsAboveFooter === "" ? showSpinnerWhileWaiting(loading, input.stderr) : loading);
    if (load.state === "quit") return;
    if (load.state === "loaded") cardsAboveFooter = `${load.cards}\n\n`;
    const footerLine = load.state === "loaded" ? input.footerLine : input.failedFooterLine;
    const frame = `${cardsAboveFooter}${footerLine}\n`;
    input.stdout.write(buildInPlaceReplacement(countPhysicalRows(previousFrame, input.stdout.columns), frame));
    previousFrame = frame;
    const pause = await Promise.race([waitForNextRefresh(input), quitOutcome]);
    if (pause.state === "quit") return;
  }
}

async function loadCards(input: WatchUsageInput): Promise<CardsLoad> {
  try {
    return { state: "loaded", cards: await input.loadCards() };
  } catch {
    return { state: "failed" };
  }
}

async function waitForNextRefresh(input: WatchUsageInput): Promise<RefreshPause> {
  await input.wait(REFRESH_MILLISECONDS);
  return { state: "elapsed" };
}
