import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditProject, selectFindings } from "./audit-project.ts";
import { readProject, runGit } from "./read-project.ts";

const PROGRAM = new URL("../rule-audit.ts", import.meta.url).pathname;
let root = tmpdir();

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "rule-audit-"));
  mkdirSync(join(root, "a/b"), { recursive: true });
  writeFileSync(join(root, "a/one.sh"), "# note\n");
  writeFileSync(join(root, "a/b/two.sh"), "ls\n# note\n");
});

afterEach(() => rmSync(root, { recursive: true }));

function runProgram(...commandArguments: readonly string[]): { exitCode: number | null; output: string } {
  const { exitCode, stdout, stderr } = Bun.spawnSync([process.execPath, PROGRAM, ...commandArguments], { cwd: root });
  return { exitCode, output: stdout.toString() + stderr.toString() };
}

describe("auditProject", () => {
  test("drops exempted findings and reports exemptions that match nothing", () => {
    const findings = auditProject(readProject(root), [
      { paths: "a/*.sh", rules: ["comment"], reason: "One." },
      { paths: "a/**", rules: ["comment"], detail: /absent/, reason: "Two." },
    ]);
    expect(findings.map(({ path, rule }) => `${path} ${rule}`)).toEqual([
      "a/b/two.sh comment",
      "scripts/rule-audit/exemptions.ts unused-exemption",
    ]);
  });

  test("selects files, folders, and the folder a file is in", () => {
    const findings = [
      { path: "a/", line: 1, rule: "folder-size", detail: "" },
      { path: "a/one.sh", line: 1, rule: "comment", detail: "" },
      { path: "ab/two.sh", line: 1, rule: "comment", detail: "" },
    ] as const;
    expect(selectFindings(findings, [])).toHaveLength(3);
    expect(selectFindings(findings, ["a"])).toHaveLength(2);
    expect(selectFindings(findings, ["a/one.sh"])).toHaveLength(2);
    expect(selectFindings(findings, ["ab/"])).toHaveLength(1);
  });

  test("skips files Git ignores", () => {
    runGit(root, ["init", "--quiet"]);
    writeFileSync(join(root, ".gitignore"), "b/\n");
    expect(readProject(root).paths).toEqual([".gitignore", "a/one.sh"]);
  });
});

describe("rule-audit", () => {
  test("prints the file, line, and fix, and exits with 1", () => {
    const { exitCode, output } = runProgram("a/b");
    expect(exitCode).toBe(1);
    expect(output).toContain('a/b/two.sh:2  [comment]  Comment "# note": delete it');
    expect(output).not.toContain("one.sh");
  });

  test("checks a commit message file", () => {
    writeFileSync(join(root, "message"), "fix: keep it\n\nThe reason.\n");
    expect(runProgram("--commit-message", "message").exitCode).toBe(0);
    writeFileSync(join(root, "message"), "keep it\n\nThe reason.\n");
    expect(runProgram("--commit-message", "message").exitCode).toBe(1);
  });

  test("rejects unknown options and paths", () => {
    expect(runProgram("--unknown").exitCode).toBe(2);
    expect(runProgram("missing").exitCode).toBe(2);
  });
});
