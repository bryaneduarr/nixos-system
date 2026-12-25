import { expect, test } from "bun:test";
import { successDetail } from "./result-details.ts";

test("a run is timed out only when its header says so", () => {
  expect(successDetail("run", "exit: 0\n\nthe request timed out")).toEqual(["exit 0"]);
  expect(successDetail("run", "exit: 124\ntimed out\n\npartial")).toEqual(["exit 124, timed out"]);
  expect(successDetail("run", "exit: 124\nterminated")).toEqual(["exit 124, terminated"]);
});

test("the strategy line is not counted as a match", () => {
  expect(successDetail("search", "Strategy: file (fff)\n\nsrc/a.ts\nsrc/b.ts")).toEqual(["2 matches"]);
});
