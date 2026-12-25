import type { Finding } from "./finding.ts";

const MAXIMUM_FILES_PER_FOLDER = 10;
const BLOCKED_WORD = /(^|[-._])(shared|common|utils?|helpers?|misc)([-._]|$)/i;
const BLOCKED_FILE = /^(main|index)\.|^default\.nix$/;
const BLOCKED_FOLDER = /^(tests?|__tests__)$/;
const KEBAB_CASE_SOURCE = /\.(ts|nix|sh)$/;
const KEBAB_CASE = /^[a-z0-9]+([-.][a-z0-9]+)*$/;

const MODULE_SUFFIX = /^(system|services|packages|scripts)\/.*\.(system|home)\.nix$/;
const FEATURE_MODULE = /^(system|services|packages|scripts)\/([^/]+)\/\2\.(system|home)\.nix$/;

export function isFeatureModule(path: string): boolean {
  return FEATURE_MODULE.test(path);
}

function isBlocked(segment: string, isFile: boolean): boolean {
  return BLOCKED_WORD.test(segment) || (isFile ? BLOCKED_FILE.test(segment) : BLOCKED_FOLDER.test(segment));
}

function checkName(path: string): readonly Finding[] {
  const segments = path.split("/");
  const fileName = segments.slice(-1).join("");
  const blocked = segments.find((segment, index) => isBlocked(segment, index === segments.length - 1));
  const findings: Finding[] = [];
  if (blocked !== undefined) findings.push({ path, line: 1, rule: "blocked-name", detail: `"${blocked}" is blocked` });
  if (KEBAB_CASE_SOURCE.test(fileName) && !KEBAB_CASE.test(fileName)) {
    findings.push({ path, line: 1, rule: "name-style", detail: `"${fileName}" is not kebab-case` });
  }
  if (MODULE_SUFFIX.test(path) && !isFeatureModule(path)) {
    findings.push({ path, line: 1, rule: "feature-module", detail: `The flake never loads "${fileName}"` });
  }
  return findings;
}

export function readFolder(path: string): string {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
}

export function checkPaths(paths: readonly string[]): readonly Finding[] {
  const folders = Map.groupBy(paths, readFolder);
  const crowded = [...folders].filter(([, files]) => files.length > MAXIMUM_FILES_PER_FOLDER);
  return [
    ...paths.flatMap(checkName),
    ...crowded.map(([folder, files]): Finding => {
      return { path: `${folder}/`, line: 1, rule: "folder-size", detail: `${files.length} files` };
    }),
  ];
}
