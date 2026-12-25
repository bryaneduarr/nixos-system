import type { Exemption } from "../exemptions.ts";
import { checkCode } from "../rules/code-rules.ts";
import { findDuplicates } from "../rules/duplicate-rules.ts";
import type { Finding } from "../rules/finding.ts";
import { checkPaths, readFolder } from "../rules/path-rules.ts";
import { checkText } from "../rules/text-rules.ts";
import { findUnusedFiles } from "../rules/unused-files.ts";
import type { Project } from "./read-project.ts";

const EXEMPTIONS_PATH = "scripts/rule-audit/exemptions.ts";

function covers({ rules, detail }: Exemption, finding: Finding): boolean {
  return rules.includes(finding.rule) && (detail === undefined || detail.test(finding.detail));
}

export function auditProject(project: Project, exemptions: readonly Exemption[]): readonly Finding[] {
  const findings = [
    ...checkPaths(project.paths),
    ...project.files.flatMap((file) => [...checkText(project.root, file), ...checkCode(file)]),
    ...findDuplicates(project.files, project.paths),
    ...findUnusedFiles(project.files),
  ];
  const matchers = exemptions.map((exemption) => ({ exemption, glob: new Bun.Glob(exemption.paths) }));
  const used = new Set<Exemption>();
  const remaining = findings.filter((finding) => {
    const matching = matchers.filter(({ exemption, glob }) => covers(exemption, finding) && glob.match(finding.path));
    for (const { exemption } of matching) used.add(exemption);
    return matching.length === 0;
  });
  const unused = exemptions
    .filter((exemption) => !used.has(exemption))
    .map((exemption): Finding => {
      return {
        path: EXEMPTIONS_PATH,
        line: 1,
        rule: "unused-exemption",
        detail: `"${exemption.paths}" matches nothing`,
      };
    });
  return [...remaining, ...unused].sort((left, right) => left.path.localeCompare(right.path) || left.line - right.line);
}

export function selectFindings(findings: readonly Finding[], requested: readonly string[]): readonly Finding[] {
  if (requested.length === 0 || requested.includes(".")) return findings;
  const wanted = requested.map((path) => path.replace(/\/$/, ""));
  return findings.filter((finding) =>
    wanted.some((path) => {
      const isInside = finding.path === path || finding.path.startsWith(`${path}/`);
      const isFolderOfFile = finding.path === `${readFolder(path)}/`;
      return isInside || isFolderOfFile;
    }),
  );
}
