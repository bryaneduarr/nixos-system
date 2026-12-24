import { describe, expect, test } from "bun:test";
import { createRecordingStream } from "./fake-terminal.test-double.ts";
import {
  HIDE_CURSOR_SEQUENCE,
  SHOW_CURSOR_SEQUENCE,
  SPINNER_LINE_RESET_SEQUENCE,
  SPINNER_TEXT,
} from "./terminal-output.ts";
import {
  createWatchFixture,
  DEFAULT_COLUMNS,
  drawFrame,
  FAILED_FRAME,
  FAILED_ONLY_FRAME,
  FAILED_ONLY_FRAME_ROWS,
  FIRST_CARDS,
  FIRST_FRAME,
  FIRST_FRAME_ROWS,
  FIRST_FRAME_ROWS_AT_NARROW_COLUMNS,
  NARROW_COLUMNS,
  redrawOver,
  SECOND_CARDS,
  SECOND_FRAME,
  WRAPPING_CARDS,
  WRAPPING_FRAME,
  WRAPPING_FRAME_ROWS_AT_NARROW_COLUMNS,
} from "./watch-usage.test-double.ts";
import { WATCH_FAILED_FOOTER_TEXT, WATCH_FOOTER_TEXT, watchUsage } from "./watch-usage.ts";

const SPINNER_FRAME_LINE = `${SPINNER_LINE_RESET_SEQUENCE}\u280b ${SPINNER_TEXT}`;

describe("watchUsage", () => {
  test("draws the first cards between the hidden and shown cursor sequences", async () => {
    const fixture = createWatchFixture({
      loads: [{ outcome: "cards", text: FIRST_CARDS }],
      quitAfterWaits: 1,
      stderrIsTTY: false,
      columns: DEFAULT_COLUMNS,
      resize: { state: "none" },
    });
    await watchUsage(fixture.input);
    expect(fixture.stdout.writes).toEqual([HIDE_CURSOR_SEQUENCE, drawFrame(FIRST_FRAME), SHOW_CURSOR_SEQUENCE]);
  });

  test("moves the cursor up over the previous frame and redraws the cards in place", async () => {
    const fixture = createWatchFixture({
      loads: [
        { outcome: "cards", text: FIRST_CARDS },
        { outcome: "cards", text: SECOND_CARDS },
      ],
      quitAfterWaits: 2,
      stderrIsTTY: false,
      columns: DEFAULT_COLUMNS,
      resize: { state: "none" },
    });
    await watchUsage(fixture.input);
    expect(fixture.stdout.writes).toEqual([
      HIDE_CURSOR_SEQUENCE,
      drawFrame(FIRST_FRAME),
      redrawOver(FIRST_FRAME_ROWS, SECOND_FRAME),
      SHOW_CURSOR_SEQUENCE,
    ]);
  });

  test("restores the cursor and draws nothing when quit arrives during a refresh that never finishes", async () => {
    const stdout = createRecordingStream({ isTTY: true, columns: DEFAULT_COLUMNS });
    const stderr = createRecordingStream({ isTTY: true, columns: DEFAULT_COLUMNS });
    await watchUsage({
      loadCards: () => new Promise<string>(() => {}),
      stdout,
      stderr,
      wait: async () => {},
      quitRequested: Promise.resolve(),
      footerLine: WATCH_FOOTER_TEXT,
      failedFooterLine: WATCH_FAILED_FOOTER_TEXT,
    });
    expect(stdout.writes).toEqual([HIDE_CURSOR_SEQUENCE, SHOW_CURSOR_SEQUENCE]);
  });

  test("shows the spinner on stderr only while the first refresh loads", async () => {
    const fixture = createWatchFixture({
      loads: [
        { outcome: "cards", text: FIRST_CARDS },
        { outcome: "cards", text: SECOND_CARDS },
      ],
      quitAfterWaits: 2,
      stderrIsTTY: true,
      columns: DEFAULT_COLUMNS,
      resize: { state: "none" },
    });
    await watchUsage(fixture.input);
    expect(fixture.stderr.writes).toEqual([SPINNER_FRAME_LINE, SPINNER_LINE_RESET_SEQUENCE]);
  });
});

describe("watchUsage when a refresh fails", () => {
  test("keeps the previous cards under the failed footer and keeps refreshing", async () => {
    const fixture = createWatchFixture({
      loads: [{ outcome: "cards", text: FIRST_CARDS }, { outcome: "throws" }, { outcome: "cards", text: SECOND_CARDS }],
      quitAfterWaits: 3,
      stderrIsTTY: false,
      columns: DEFAULT_COLUMNS,
      resize: { state: "none" },
    });
    await watchUsage(fixture.input);
    expect(fixture.stdout.writes).toEqual([
      HIDE_CURSOR_SEQUENCE,
      drawFrame(FIRST_FRAME),
      redrawOver(FIRST_FRAME_ROWS, FAILED_FRAME),
      redrawOver(FIRST_FRAME_ROWS, SECOND_FRAME),
      SHOW_CURSOR_SEQUENCE,
    ]);
  });

  test("shows only the failed footer when the first refresh fails", async () => {
    const fixture = createWatchFixture({
      loads: [{ outcome: "throws" }],
      quitAfterWaits: 1,
      stderrIsTTY: false,
      columns: DEFAULT_COLUMNS,
      resize: { state: "none" },
    });
    await watchUsage(fixture.input);
    expect(fixture.stdout.writes).toEqual([HIDE_CURSOR_SEQUENCE, drawFrame(FAILED_ONLY_FRAME), SHOW_CURSOR_SEQUENCE]);
  });

  test("replaces the failed footer with the cards once a later refresh succeeds", async () => {
    const fixture = createWatchFixture({
      loads: [{ outcome: "throws" }, { outcome: "cards", text: FIRST_CARDS }],
      quitAfterWaits: 2,
      stderrIsTTY: false,
      columns: DEFAULT_COLUMNS,
      resize: { state: "none" },
    });
    await watchUsage(fixture.input);
    expect(fixture.stdout.writes).toEqual([
      HIDE_CURSOR_SEQUENCE,
      drawFrame(FAILED_ONLY_FRAME),
      redrawOver(FAILED_ONLY_FRAME_ROWS, FIRST_FRAME),
      SHOW_CURSOR_SEQUENCE,
    ]);
  });
});

describe("watchUsage row counting", () => {
  test("counts a line wider than the terminal as every row it wraps to", async () => {
    const fixture = createWatchFixture({
      loads: [
        { outcome: "cards", text: WRAPPING_CARDS },
        { outcome: "cards", text: SECOND_CARDS },
      ],
      quitAfterWaits: 2,
      stderrIsTTY: false,
      columns: NARROW_COLUMNS,
      resize: { state: "none" },
    });
    await watchUsage(fixture.input);
    expect(fixture.stdout.writes).toEqual([
      HIDE_CURSOR_SEQUENCE,
      drawFrame(WRAPPING_FRAME),
      redrawOver(WRAPPING_FRAME_ROWS_AT_NARROW_COLUMNS, SECOND_FRAME),
      SHOW_CURSOR_SEQUENCE,
    ]);
  });

  test("counts the previous frame at the terminal width in effect when the redraw happens", async () => {
    const fixture = createWatchFixture({
      loads: [
        { outcome: "cards", text: FIRST_CARDS },
        { outcome: "cards", text: SECOND_CARDS },
      ],
      quitAfterWaits: 2,
      stderrIsTTY: false,
      columns: DEFAULT_COLUMNS,
      resize: { state: "after-first-wait", columns: NARROW_COLUMNS },
    });
    await watchUsage(fixture.input);
    expect(fixture.stdout.writes).toEqual([
      HIDE_CURSOR_SEQUENCE,
      drawFrame(FIRST_FRAME),
      redrawOver(FIRST_FRAME_ROWS_AT_NARROW_COLUMNS, SECOND_FRAME),
      SHOW_CURSOR_SEQUENCE,
    ]);
  });
});
