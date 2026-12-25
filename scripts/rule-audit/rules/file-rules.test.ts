import { describe, expect, test } from "bun:test";
import { createSourceFile } from "../project/source-file.ts";
import { findDuplicates } from "./duplicate-rules.ts";
import { checkPaths } from "./path-rules.ts";
import { checkText } from "./text-rules.ts";
import { findUnusedFiles } from "./unused-files.ts";

const ROOT = new URL("..", import.meta.url).pathname;

function textFindings(path: string, text: string): readonly string[] {
  return checkText(ROOT, createSourceFile(path, text)).map(({ line, rule }) => `${line} ${rule}`);
}

function pathRules(path: string): readonly string[] {
  return checkPaths([path]).map(({ rule }) => rule);
}

describe("paths", () => {
  test("report names that say nothing", () => {
    for (const path of ["a/shared/b.ts", "a/text-utils.ts", "main.sh", "a/index.ts", "a/default.nix", "a/tests/b.sh"]) {
      expect(pathRules(path)).toEqual(["blocked-name"]);
    }
  });

  test("allow names that only contain a blocked word", () => {
    for (const path of ["a/commonmark.ts", "a/domain.ts", "a/reindex.sh", "a/miscellaneous.nix", "a/init.lua"]) {
      expect(pathRules(path)).toEqual([]);
    }
  });

  test("report code files that are not kebab-case", () => {
    expect(pathRules("a/readFile.ts")).toEqual(["name-style"]);
    expect(pathRules("a/read-file.test.ts")).toEqual([]);
    expect(pathRules("README.md")).toEqual([]);
  });

  test("report modules the flake does not load", () => {
    for (const path of ["packages/a/b.home.nix", "system/a/b/b.system.nix", "scripts/a.home.nix"]) {
      expect(pathRules(path)).toEqual(["feature-module"]);
    }
    for (const path of ["packages/a/a.home.nix", "services/a/a.system.nix", "hosts/wsl/laptop.home.nix"]) {
      expect(pathRules(path)).toEqual([]);
    }
  });

  test("count only the files directly in a folder", () => {
    const files = Array.from({ length: 10 }, (_, index) => `a/file-${index}.ts`);
    expect(checkPaths([...files, "a/b/one.ts"])).toEqual([]);
    expect(checkPaths([...files, "a/ten.ts"])).toMatchObject([{ path: "a/", rule: "folder-size" }]);
  });
});

describe("text", () => {
  test("reports the first line past the limit", () => {
    expect(textFindings("a.ts", "a;\n".repeat(200))).toEqual([]);
    expect(textFindings("a.ts", "a;\n".repeat(201))).toEqual(["201 file-length"]);
  });

  test("reports comments but not tool lines", () => {
    expect(textFindings("a.sh", "#!/usr/bin/env bash\nls\n# note\n")).toEqual(["3 comment"]);
  });

  test("allows what the keyboard types and reports the rest", () => {
    expect(textFindings("a.md", "ni\u00f1o \u00bfqu\u00e9? \u20ac5 \u00c5 \u00df\n")).toEqual([]);
    for (const character of ["\u2014", "\u2013", "\u2500", "\uf013", "\u{f048b}", "\u00a0", "\u200b", "\u001b"]) {
      expect(textFindings("a.md", `a\n${character}\n`)).toEqual(["2 character"]);
    }
  });

  test("reports links to missing files", () => {
    const text = "[a](finding.ts) [b](missing.md#x) [c](https://example.com) [d](#part) `[e](missing.md)`\n";
    expect(textFindings("rules/a.md", text)).toEqual(["1 broken-link"]);
    const titled = `[a](missing.md "Title")\n[b](finding.ts 'Title')\n[c](100%.md)\n`;
    expect(textFindings("rules/a.md", titled)).toEqual(["1 broken-link", "3 broken-link"]);
  });

  test("reports Python by extension and by shebang", () => {
    expect(textFindings("a.py", "run()\n")).toEqual(["1 python"]);
    expect(textFindings("bin/tool", "#!/usr/bin/env python3\nrun()\n")).toEqual(["1 python"]);
    expect(textFindings("bin/tool", "#!/usr/bin/env bash\npython3 a\n")).toEqual([]);
  });

  test("reports text shaped like a key", () => {
    expect(textFindings("a.nix", `a = "ghp_${"a1".repeat(18)}";\n`)).toEqual(["1 secret"]);
    expect(textFindings("a.nix", 'hash = "sha256-k9mBAfoPgJvWny0e23qqjuWFUPOkceb+9GWnfMK/fWs=";\n')).toEqual([]);
  });
});

describe("unused files", () => {
  const find = (files: Readonly<Record<string, string>>): readonly string[] =>
    findUnusedFiles(Object.entries(files).map(([path, text]) => createSourceFile(path, text))).map(({ path }) => path);

  test("are files no other file names", () => {
    const files = {
      "a/one.sh": "one.sh",
      "a/two.sh": "",
      "a/a.nix": "./two.sh",
      "b.jq": "",
      "c.md": "a.nix two.sh.bak",
    };
    expect(find(files)).toEqual(["a/one.sh", "b.jq"]);
  });

  test("are not entry points or required Lua modules", () => {
    const entryPoints = [
      "flake.nix",
      "packages/a/a.home.nix",
      "a/a.test.sh",
      "nvim/init.lua",
      "nvim/lua/plugins/a.lua",
    ];
    expect(find(Object.fromEntries(entryPoints.map((path) => [path, ""])))).toEqual([]);
    const modules = {
      "nvim/lua/config/a.lua": "",
      "nvim/lua/config/b.lua": "",
      "nvim/init.lua": 'require("config.a")',
    };
    expect(find(modules)).toEqual(["nvim/lua/config/b.lua"]);
  });
});

describe("duplicates", () => {
  const paths = ["a/package.json", "a/b/package.json"];
  const find = (files: Readonly<Record<string, string>>): readonly string[] =>
    findDuplicates(
      Object.entries(files).map(([path, text]) => createSourceFile(path, text)),
      paths,
    ).map(({ path, line, rule }) => `${path}:${line} ${rule}`);

  test("report a repeated function or constant in one project", () => {
    expect(find({ "a/one.ts": "function read() {}\n", "a/two.ts": "\nexport const read = () => 1;\n" })).toEqual([
      "a/two.ts:2 duplicate-function",
    ]);
    expect(find({ "a/one.ts": "const LIMIT = 4;\n", "a/two.ts": "const LIMIT = 4;\n" })).toEqual([
      "a/two.ts:1 duplicate-constant",
    ]);
    expect(find({ "a/one.ts": 'export const A = " | ";\n', "a/two.ts": 'export const B = " | ";\n' })).toEqual([
      "a/two.ts:1 duplicate-constant",
    ]);
  });

  test("leave other projects, private values, and plain words alone", () => {
    expect(find({ "a/one.ts": "function read() {}\n", "a/b/two.ts": "function read() {}\n" })).toEqual([]);
    expect(find({ "a/one.ts": "const LIMIT = 4;\n", "a/two.ts": "const LIMIT = 5;\n" })).toEqual([]);
    expect(find({ "a/one.ts": 'export const A = "red";\n', "a/two.ts": 'export const B = "red";\n' })).toEqual([]);
  });
});
