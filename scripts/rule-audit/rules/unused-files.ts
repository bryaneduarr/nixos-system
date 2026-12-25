import type { SourceFile } from "../project/source-file.ts";
import type { Finding } from "./finding.ts";
import { isFeatureModule } from "./path-rules.ts";

const CHECKED_FILE = /\.(sh|lua|jq|cjs|nix)$/;
const FILE_NAME = /[\w.-]+\.(?:sh|lua|jq|cjs|nix)\b/g;
const ENTRY_POINT = /\.test\.|(^|\/)flake\.nix$|(^|\/)nvim\/(init\.lua$|lua\/plugins\/|after\/)/;
const LUA_MODULE = /(?:^|\/)lua\/(.+?)(?:\/init)?\.lua$/;

function findMentions(files: readonly SourceFile[]): ReadonlyMap<string, ReadonlySet<string>> {
  const pathsByName = new Map<string, Set<string>>();
  for (const { path, text } of files) {
    for (const [name] of text.matchAll(FILE_NAME)) {
      const paths = pathsByName.get(name) ?? new Set<string>();
      pathsByName.set(name, paths.add(path));
    }
  }
  return pathsByName;
}

function isRequired(path: string, files: readonly SourceFile[]): boolean {
  const moduleName = LUA_MODULE.exec(path)?.[1]?.replaceAll("/", ".");
  if (moduleName === undefined) return false;
  return files.some(({ path: other, text }) => {
    return other !== path && (text.includes(`"${moduleName}"`) || text.includes(`'${moduleName}'`));
  });
}

export function findUnusedFiles(files: readonly SourceFile[]): readonly Finding[] {
  const mentions = findMentions(files);
  return files
    .filter(({ path }) => CHECKED_FILE.test(path) && !ENTRY_POINT.test(path) && !isFeatureModule(path))
    .filter(({ path }) => {
      const mentioningPaths = [...(mentions.get(path.slice(path.lastIndexOf("/") + 1)) ?? [])];
      return mentioningPaths.every((other) => other === path) && !isRequired(path, files);
    })
    .map(({ path }) => ({ path, line: 1, rule: "unused-file", detail: "No other file names it" }));
}
