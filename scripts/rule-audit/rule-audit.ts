import { existsSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { EXEMPTIONS } from "./exemptions.ts";
import { auditProject, selectFindings } from "./project/audit-project.ts";
import { readProject, runGit } from "./project/read-project.ts";
import { findMessageProblems } from "./rules/commit-message.ts";
import { describeFinding, type Finding } from "./rules/finding.ts";

const USAGE = `Usage: rule-audit [options] [paths]
  Checks the whole repository, or reports only on the given files and folders.
  --root <folder>          Check this folder instead of the current repository.
  --summary                Print counts per area and rule instead of each finding.
  --commits <range>        Check commit messages, such as main..HEAD.
  --commit-message <file>  Check one commit message file.`;
const EXIT_USAGE = 2;

function countBy(findings: readonly Finding[], readKey: (finding: Finding) => string): string {
  const groups = [...Map.groupBy(findings, readKey)].sort(([, left], [, right]) => right.length - left.length);
  return groups.map(([key, group]) => `${String(group.length).padStart(6)}  ${key}`).join("\n");
}

function readArea(finding: Finding): string {
  return finding.path.split("/").slice(0, 2).join("/");
}

function readCommitFindings(root: string, range: string): readonly Finding[] {
  const commits = runGit(root, ["log", "--no-merges", "--format=%h%x00%B%x01", range]).split("\u0001");
  return commits.flatMap((commit) => {
    const [hash, message] = commit.trim().split("\0");
    if (hash === undefined || message === undefined) return [];
    return findMessageProblems(message).map((detail) => ({ path: hash, line: 1, rule: "commit-message", detail }));
  });
}

function findRoot(): string {
  const parents = [process.cwd()];
  for (const folder of parents) {
    if (existsSync(join(folder, ".git"))) return folder;
    if (resolve(folder, "..") !== folder) parents.push(resolve(folder, ".."));
  }
  return process.cwd();
}

function readCommandLine() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        root: { type: "string", default: findRoot() },
        summary: { type: "boolean", default: false },
        commits: { type: "string" },
        "commit-message": { type: "string" },
      },
    });
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : error}\n${USAGE}`);
    process.exit(EXIT_USAGE);
  }
}

function collectFindings(): readonly Finding[] {
  const { values, positionals } = commandLine;
  const root = resolve(values.root);
  const messageFile = values["commit-message"];
  if (messageFile !== undefined) {
    return findMessageProblems(readFileSync(messageFile, "utf8")).map((detail) => {
      return { path: messageFile, line: 1, rule: "commit-message", detail };
    });
  }
  if (values.commits !== undefined) return readCommitFindings(root, values.commits);
  const requested = positionals.map((path) => relative(root, resolve(path)) || ".");
  const missing = requested.find((path) => path.startsWith("..") || !existsSync(join(root, path)));
  if (missing !== undefined) {
    console.error(`No such path in ${root}: ${missing}\n${USAGE}`);
    process.exit(EXIT_USAGE);
  }
  return selectFindings(auditProject(readProject(root), EXEMPTIONS), requested);
}

const commandLine = readCommandLine();
const findings = collectFindings();
if (commandLine.values.summary) {
  console.log(`${countBy(findings, readArea)}\n\n${countBy(findings, (finding) => finding.rule)}`);
} else {
  for (const finding of findings) console.log(describeFinding(finding));
}
console.log(`rule-audit: ${findings.length} finding(s)`);
process.exit(findings.length > 0 ? 1 : 0);
