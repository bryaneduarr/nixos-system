import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { replaceOnce } from "./source-edit.ts";

const directory = mkdtempSync(join(tmpdir(), "source-edit-"));
const file = join(directory, "module.js");

beforeEach(() => writeFileSync(file, "start(); stop();"));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

test("dollar patterns in the replacement stay literal", () => {
  replaceOnce(file, "start()", "run('$&', '$$')");
  expect(readFileSync(file, "utf8")).toBe("run('$&', '$$'); stop();");
});

test("a target that is missing or repeated stops the patch", () => {
  expect(() => replaceOnce(file, "pause()", "")).toThrow("exactly one match");
  expect(() => replaceOnce(file, "();", "")).toThrow("exactly one match");
});
