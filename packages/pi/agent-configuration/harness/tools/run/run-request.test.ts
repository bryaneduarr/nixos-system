import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareRunArguments, prepareRunDirectory, splitLeadingCd } from "./run-request.ts";

const createdDirectories: string[] = [];

async function sessionDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "pi-run-directory-"));
  createdDirectories.push(directory);
  return directory;
}

test("moves a leading cd into cwd", () => {
  expect(prepareRunArguments({ command: "cd /tmp/example && ls -la", timeoutMs: 5000 })).toEqual({
    command: "ls -la",
    cwd: "/tmp/example",
    timeoutMs: 5000,
  });
});

test("keeps the command unchanged when cwd is already given", () => {
  expect(prepareRunArguments({ command: "cd src && ls", cwd: "apps/web" })).toEqual({
    command: "cd src && ls",
    cwd: "apps/web",
  });
});

test("accepts the run key that some models send instead of command", () => {
  expect(prepareRunArguments({ run: "git status" })).toEqual({ command: "git status" });
});

test("rejects arguments without a command", () => {
  expect(() => prepareRunArguments({ cwd: "/tmp" })).toThrow("run requires 'command'.");
  expect(() => prepareRunArguments("git status")).toThrow("run expects");
});

describe("prepare run directory", () => {
  afterEach(async () => {
    for (const directory of createdDirectories.splice(0)) {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("uses the session directory when no other directory is requested", async () => {
    const directory = await sessionDirectory();

    expect(await prepareRunDirectory(directory, ".")).toEqual({ state: "ready", directory });
  });

  test("creates a nested directory that does not exist yet", async () => {
    const directory = await sessionDirectory();
    const target = join(directory, "work", "check");

    expect(await prepareRunDirectory(directory, "work/check")).toEqual({ state: "ready", directory: target });
    expect((await stat(target)).isDirectory()).toBe(true);
  });

  test("blocks a path that already exists as a file", async () => {
    const directory = await sessionDirectory();
    const target = join(directory, "notes.txt");
    await writeFile(target, "text");

    expect(await prepareRunDirectory(directory, "notes.txt")).toEqual({
      state: "blocked",
      directory: target,
      reason: "not-a-directory",
    });
  });

  test("blocks a directory whose parent is a file", async () => {
    const directory = await sessionDirectory();
    const target = join(directory, "notes.txt", "work");
    await writeFile(join(directory, "notes.txt"), "text");

    expect(await prepareRunDirectory(directory, "notes.txt/work")).toEqual({
      state: "blocked",
      directory: target,
      reason: "cannot-create",
    });
  });
});

test("splits a plain cd followed by &&", () => {
  expect(splitLeadingCd("cd /home/example/project && git status")).toEqual({
    kind: "split",
    directory: "/home/example/project",
    command: "git status",
  });
});

test("splits a cd followed by a semicolon and keeps later cd commands", () => {
  expect(splitLeadingCd("cd apps/web; cd src && ls")).toEqual({
    kind: "split",
    directory: "apps/web",
    command: "cd src && ls",
  });
});

test("unquotes quoted directories", () => {
  expect(splitLeadingCd(`cd "/tmp/with space" && ls`)).toEqual({
    kind: "split",
    directory: "/tmp/with space",
    command: "ls",
  });
  expect(splitLeadingCd("cd '~/x' && ls")).toEqual({ kind: "split", directory: "~/x", command: "ls" });
});

test("keeps commands whose cd depends on the shell", () => {
  expect(splitLeadingCd("cd $HOME && ls")).toEqual({ kind: "none" });
  expect(splitLeadingCd("cd $(git rev-parse --show-toplevel) && ls")).toEqual({ kind: "none" });
  expect(splitLeadingCd("cd /tmp || exit 1")).toEqual({ kind: "none" });
  expect(splitLeadingCd("cd /tmp")).toEqual({ kind: "none" });
  expect(splitLeadingCd("git status")).toEqual({ kind: "none" });
});
