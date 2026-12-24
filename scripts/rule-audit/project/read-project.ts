import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createSourceFile, type SourceFile } from "./source-file.ts";

const IGNORED_FOLDER = /(^|\/)(node_modules|\.git)(\/|$)/;
const NULL_BYTE = "\0";

export interface Project {
  readonly root: string;
  readonly paths: readonly string[];
  readonly files: readonly SourceFile[];
}

export function runGit(directory: string, commandArguments: readonly string[]): string {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["git", "-C", directory, ...commandArguments]);
  if (exitCode !== 0) throw new Error(`git ${commandArguments.join(" ")} failed: ${stderr.toString().trim()}`);
  return stdout.toString();
}

function listPaths(root: string): readonly string[] {
  if (!existsSync(join(root, ".git"))) {
    return readdirSync(root, { recursive: true, encoding: "utf8" }).filter((path) => !IGNORED_FOLDER.test(path));
  }
  return runGit(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).split(NULL_BYTE);
}

export function readProject(root: string): Project {
  const paths = [...new Set(listPaths(root))]
    .filter((path) => path !== "" && existsSync(join(root, path)) && lstatSync(join(root, path)).isFile())
    .sort();
  const files = paths.flatMap((path) => {
    const text = readFileSync(join(root, path), "utf8");
    return text.includes(NULL_BYTE) ? [] : [createSourceFile(path, text)];
  });
  return { root, paths, files };
}
