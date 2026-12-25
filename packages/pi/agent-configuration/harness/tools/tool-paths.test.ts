import { afterAll, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { expandHome, resolveToolPath, writeArtifact } from "./tool-paths.ts";

const workspace = await mkdtemp(join(tmpdir(), "tool-paths-"));

afterAll(() => rm(workspace, { recursive: true, force: true }));

test("expands the home alias and prefix", () => {
  expect(expandHome("~")).toBe(homedir());
  expect(expandHome("~/work")).toBe(join(homedir(), "work"));
});

test("keeps other paths unchanged", () => {
  expect(expandHome("/tmp/work")).toBe("/tmp/work");
  expect(expandHome("work/~")).toBe("work/~");
});

test("tool paths expand the home prefix with and without a mention sign", () => {
  expect(resolveToolPath("/tmp", "~/work")).toBe(join(homedir(), "work"));
  expect(resolveToolPath("/tmp", "@~/work")).toBe(join(homedir(), "work"));
  expect(resolveToolPath("/tmp", "@src")).toBe("/tmp/src");
});

test("logs written at the same time each keep their own file", async () => {
  const contents = Array.from({ length: 8 }, (_, index) => `output ${index}`);
  const paths = await Promise.all(
    contents.map((content) => writeArtifact({ cwd: workspace, kind: "runs", extension: "log", content })),
  );

  expect(new Set(paths).size).toBe(contents.length);
  expect(await Promise.all(paths.map((path) => readFile(join(workspace, path), "utf8")))).toEqual(contents);
});
