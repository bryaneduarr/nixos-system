import type { SourceFile } from "../project/source-file.ts";
import type { Finding, Rule } from "./finding.ts";
import { readFolder } from "./path-rules.ts";

interface Declaration {
  readonly path: string;
  readonly line: number;
  readonly keys: readonly string[];
  readonly name: string;
}

const FUNCTION =
  /^(?:export\s+)?(?:async\s+)?function\s+(\w+)|^(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s+)?(?:\([^)]*\)|\w+)\s*(?::\s*[^=]+)?=>/;
const CONSTANT = /^(export )?const (\w+)(?::\s*[^=]+)? = ("[^"\n]*"|'[^'\n]*'|\d[\d_.]*);/;
const DECORATIVE_TEXT = /^["'](?=.*[^\w-].*["']$)..+["']$/;
const PROJECT_MANIFEST = "package.json";

function readFunctions({ path, codeLines }: SourceFile): readonly Declaration[] {
  return codeLines.flatMap((code, index) => {
    const name = FUNCTION.exec(code)
      ?.slice(1)
      .find((group) => group !== undefined);
    return name === undefined ? [] : [{ path, line: index + 1, name, keys: [name] }];
  });
}

function readConstants({ path, lines }: SourceFile): readonly Declaration[] {
  return lines.flatMap((text, index) => {
    const found = CONSTANT.exec(text);
    if (found === null) return [];
    const [, exported, name, value] = found;
    if (name === undefined || value === undefined) return [];
    const keys = [`${name}=${value}`];
    if (exported !== undefined) keys.push(name);
    if (exported !== undefined && DECORATIVE_TEXT.test(value)) keys.push(value);
    return [{ path, line: index + 1, name, keys }];
  });
}

function reportRepeats(declarations: readonly Declaration[], rule: Rule): readonly Finding[] {
  const firstByKey = new Map<string, Declaration>();
  return declarations.flatMap((declaration) => {
    const first = declaration.keys.map((key) => firstByKey.get(key)).find((found) => found !== undefined);
    for (const key of declaration.keys) if (!firstByKey.has(key)) firstByKey.set(key, declaration);
    if (first === undefined || first.path === declaration.path) return [];
    const detail = `"${declaration.name}" repeats ${first.path}:${first.line}`;
    return [{ path: declaration.path, line: declaration.line, rule, detail }];
  });
}

export function findDuplicates(files: readonly SourceFile[], paths: readonly string[]): readonly Finding[] {
  const projects = paths
    .filter((path) => path.endsWith(`/${PROJECT_MANIFEST}`))
    .map(readFolder)
    .sort((left, right) => right.length - left.length);
  const readProject = (path: string): string => projects.find((project) => path.startsWith(`${project}/`)) ?? ".";
  const typescript = files.filter((file) => file.path.endsWith(".ts"));
  return [...Map.groupBy(typescript, (file) => readProject(file.path)).values()].flatMap((projectFiles) => [
    ...reportRepeats(projectFiles.flatMap(readFunctions), "duplicate-function"),
    ...reportRepeats(projectFiles.flatMap(readConstants), "duplicate-constant"),
  ]);
}
