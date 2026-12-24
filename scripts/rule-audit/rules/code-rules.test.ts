import { describe, expect, test } from "bun:test";
import { createSourceFile } from "../project/source-file.ts";
import { checkCode } from "./code-rules.ts";
import { findMessageProblems } from "./commit-message.ts";

function rulesIn(path: string, text: string): readonly string[] {
  return checkCode(createSourceFile(path, text)).map(({ rule }) => rule);
}

const inTypescript = (text: string): readonly string[] => rulesIn("a.ts", text);
const inNix = (text: string): readonly string[] => rulesIn("a.nix", text);

describe("TypeScript", () => {
  test("reports casts but not as const, import names, or key remapping", () => {
    expect(inTypescript("const row = value as Row;")).toEqual(["type-assertion"]);
    expect(inTypescript("const row = value as unknown;")).toEqual(["type-assertion"]);
    expect(inTypescript("const names = ['a'] as const;")).toEqual([]);
    expect(inTypescript('import {\n  a as b,\n} from "./c.ts";')).toEqual([]);
    expect(inTypescript("type Named = { [Key in keyof Row as Lowercase<Key>]: Row[Key] };")).toEqual([]);
  });

  test("reports any but not the word in text or names", () => {
    for (const text of ["let a: any;", "const a: Map<string, any> = b;", "const a = z.any();"]) {
      expect(inTypescript(text)).toEqual(["explicit-any"]);
    }
    for (const text of ['const a = ": any";', "const many: Company = any(b);", "const a = [any.b];"]) {
      expect(inTypescript(text)).toEqual([]);
    }
  });

  test("reports suppressed errors without a reason", () => {
    expect(inTypescript("// @ts-ignore because\nrun();")).toEqual(["suppressed-error"]);
    expect(inTypescript("// @ts-expect-error\nrun();")).toEqual(["suppressed-error"]);
    expect(inTypescript("// @ts-expect-error the library types this wrongly\nrun();")).toEqual([]);
    expect(rulesIn("a.lua", "---@diagnostic disable-next-line\nrun()")).toEqual(["suppressed-error"]);
  });

  test("reports invented defaults but not real fallbacks", () => {
    for (const text of ['a ?? ""', "a || 0", 'a === undefined ? "" : a.b', "a !== null ? a.b : 0"]) {
      expect(inTypescript(`const b = ${text};`)).toEqual(["fabricated-default"]);
    }
    for (const text of ["a ?? []", "a || 0.5", "a > 0 ? 0 : 1", "a ?? fallback"]) {
      expect(inTypescript(`const b = ${text};`)).toEqual([]);
    }
  });

  test("reports unchecked defaults and assignments", () => {
    expect(inTypescript("let release!: () => void;")).toEqual(["definite-assignment"]);
    expect(inTypescript("switch (a) {\n  default:\n    return b;\n}")).toEqual(["unchecked-default"]);
    expect(inTypescript("switch (a) {\n  default:\n    return a satisfies never;\n}")).toEqual([]);
  });

  test("reports more than three parameters but not arguments or one object", () => {
    expect(inTypescript("function a(b: B, c: C, d: D, e: E): void {}")).toEqual(["positional-parameters"]);
    expect(inTypescript("const a = (\n  b,\n  c,\n  d,\n  e,\n) => b;")).toEqual(["positional-parameters"]);
    expect(inTypescript("run(b, c, d, e);")).toEqual([]);
    expect(inTypescript("function a({ b, c, d, e }: B, f: Map<C, D>, g: (h: H) => void): void {}")).toEqual([]);
  });
});

describe("Nix", () => {
  test("reports open scopes, loose types, and impure builtins", () => {
    expect(inNix("with lib;\n{ }")).toEqual(["nix-scope"]);
    expect(inNix("rec { a = 1; }")).toEqual(["nix-scope"]);
    expect(inNix("type = types.anything;")).toEqual(["nix-loose-type"]);
    expect(inNix('a = builtins.getEnv "HOME";')).toEqual(["nix-impure"]);
  });

  test("allows package lists, precise types, and impure tests", () => {
    expect(inNix("packages =\n  with pkgs;\n  [ git ];")).toEqual([]);
    expect(inNix("type = types.attrsOf types.str;")).toEqual([]);
    expect(rulesIn("a.test.nix", "system = builtins.currentSystem;")).toEqual([]);
  });
});

describe("commit messages", () => {
  const body = "\n\nThe check reads the message.\n";

  test("accept Conventional Commits and titles Git writes", () => {
    expect(findMessageProblems(`fix(wsl)!: keep the shell${body}`)).toEqual([]);
    expect(findMessageProblems("Merge branch 'a'")).toEqual([]);
    expect(findMessageProblems(`docs: add notes${body}# Please enter the message${"-".repeat(80)}\n`)).toEqual([]);
  });

  test("report each broken limit", () => {
    expect(findMessageProblems(`update files${body}`)).toHaveLength(1);
    expect(findMessageProblems(`feat: end with a period.${body}`)).toHaveLength(1);
    expect(findMessageProblems(`feat: ${"a".repeat(45)}${body}`)).toHaveLength(1);
    expect(findMessageProblems(`feat: a thing\n\n${"a".repeat(73)}\n`)).toHaveLength(1);
    expect(findMessageProblems("feat: a thing\n")).toHaveLength(1);
    expect(findMessageProblems("feat: a thing\nno blank line\n\nBody.\n")).toHaveLength(1);
    expect(findMessageProblems(`feat: a thing${body}\nCo-Authored-By: Claude <a@example.com>\n`)).toHaveLength(1);
  });
});
