import { describe, expect, test } from "bun:test";
import { ANSI_ESCAPE } from "../cards/card-text.ts";
import { createRecordingStream } from "./fake-terminal.test-double.ts";
import {
  buildInPlaceReplacement,
  countPhysicalRows,
  readTerminalSettings,
  SPINNER_LINE_RESET_SEQUENCE,
  SPINNER_TEXT,
  showSpinnerWhileWaiting,
} from "./terminal-output.ts";

describe("buildInPlaceReplacement", () => {
  test("clears below the cursor without moving it when nothing was printed before", () => {
    expect(buildInPlaceReplacement(0, "cards\n")).toBe(`\r${ANSI_ESCAPE}[0Jcards\n`);
  });

  test("moves up by the rows printed before, then clears below", () => {
    const moveUp = `${ANSI_ESCAPE}[3A`;
    expect(buildInPlaceReplacement(3, "cards\n")).toBe(`\r${moveUp}${ANSI_ESCAPE}[0Jcards\n`);
  });
});

const COLORED_FOUR_CHARACTERS = `${ANSI_ESCAPE}[31mabcd${ANSI_ESCAPE}[0m\n`;

describe("countPhysicalRows", () => {
  test("counts one row for each line that fits the width", () => {
    expect(countPhysicalRows("abc\ndef\n", 10)).toBe(2);
  });

  test("counts every row a line wraps to at the given width", () => {
    expect(countPhysicalRows("abcdefghijkl\n", 5)).toBe(3);
  });

  test("counts a blank line as one row", () => {
    expect(countPhysicalRows("\n", 5)).toBe(1);
  });

  test("counts colored text by its visible width", () => {
    expect(countPhysicalRows(COLORED_FOUR_CHARACTERS, 4)).toBe(1);
  });

  test("counts nothing for an empty frame", () => {
    expect(countPhysicalRows("", 80)).toBe(0);
  });

  test("assumes the default width when the terminal reports no columns", () => {
    expect(countPhysicalRows(`${"a".repeat(81)}\n`, 0)).toBe(2);
  });
});

function terminalWithColumns(columns: number) {
  return createRecordingStream({ isTTY: true, columns });
}

describe("readTerminalSettings", () => {
  test("enables colors and uses the terminal width on a terminal", () => {
    expect(readTerminalSettings({}, terminalWithColumns(90))).toEqual({
      colorEnabled: true,
      width: 90,
    });
  });

  test("disables colors when NO_COLOR is set to any non-empty value", () => {
    const settings = readTerminalSettings({ NO_COLOR: "1" }, terminalWithColumns(90));
    expect(settings.colorEnabled).toBe(false);
  });

  test("keeps colors when NO_COLOR is set but empty", () => {
    const settings = readTerminalSettings({ NO_COLOR: "" }, terminalWithColumns(90));
    expect(settings.colorEnabled).toBe(true);
  });

  test("disables colors and uses 80 columns when output is not a terminal", () => {
    const piped = createRecordingStream({ isTTY: false, columns: 0 });
    expect(readTerminalSettings({}, piped)).toEqual({ colorEnabled: false, width: 80 });
  });

  test("clamps the terminal width to between 40 and 100 columns", () => {
    expect(readTerminalSettings({}, terminalWithColumns(20)).width).toBe(40);
    expect(readTerminalSettings({}, terminalWithColumns(300)).width).toBe(100);
  });
});

describe("showSpinnerWhileWaiting", () => {
  test("writes nothing when the output is not a terminal", async () => {
    const output = createRecordingStream({ isTTY: false, columns: 0 });
    expect(await showSpinnerWhileWaiting(Promise.resolve("done"), output)).toBe("done");
    expect(output.writes).toEqual([]);
  });

  test("draws the first frame and clears the line once the work finishes", async () => {
    const output = createRecordingStream({ isTTY: true, columns: 80 });
    expect(await showSpinnerWhileWaiting(Promise.resolve("done"), output)).toBe("done");
    expect(output.writes).toEqual([
      `${SPINNER_LINE_RESET_SEQUENCE}\u280b ${SPINNER_TEXT}`,
      SPINNER_LINE_RESET_SEQUENCE,
    ]);
  });

  test("clears the line even when the work fails", async () => {
    const output = createRecordingStream({ isTTY: true, columns: 80 });
    const failedWork = Promise.reject(new Error("example-failure"));
    await expect(showSpinnerWhileWaiting(failedWork, output)).rejects.toThrow("example-failure");
    expect(output.writes.at(-1)).toBe(SPINNER_LINE_RESET_SEQUENCE);
  });
});
