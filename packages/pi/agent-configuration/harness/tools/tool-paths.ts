import { access, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";

const pathQueues = new Map<string, Promise<void>>();
const HOME_DIRECTORY_ALIAS = "~";
const HOME_PREFIX = "~/";
export const WORK_DIR = ".agent";
export const RUN_DIR = "runs";
export const RUN_OUTPUT_EXTENSION = "log";

interface ArtifactWriteRequest {
  readonly cwd: string;
  readonly kind: string;
  readonly extension: string;
  readonly content: string;
}

export function expandHome(requestedPath: string): string {
  if (requestedPath === HOME_DIRECTORY_ALIAS) return homedir();
  return requestedPath.startsWith(HOME_PREFIX)
    ? join(homedir(), requestedPath.slice(HOME_PREFIX.length))
    : requestedPath;
}

export async function isReadableFile(path: string): Promise<boolean> {
  try {
    await readFile(path, "utf8");
    return true;
  } catch {
    return false;
  }
}

export async function pathExists(absolutePath: string): Promise<boolean> {
  try {
    await access(absolutePath);
    return true;
  } catch {
    return false;
  }
}

export function stripAtPrefix(pathText: string): string {
  return pathText.startsWith("@") ? pathText.slice(1) : pathText;
}

export function resolveToolPath(cwd: string, requestedPath: string): string {
  const path = stripAtPrefix(requestedPath);
  return isAbsolute(path) ? path : resolve(cwd, path);
}

export function withPathLock<T>(path: string, task: () => Promise<T>): Promise<T> {
  const previous = pathQueues.get(path) ?? Promise.resolve();
  const next = previous.then(task, task);
  pathQueues.set(
    path,
    next.then(
      () => undefined,
      () => undefined,
    ),
  );
  return next;
}

async function nextArtifactId(dir: string): Promise<string> {
  await mkdir(dir, { recursive: true });
  let max = 0;
  try {
    for (const name of await readdir(dir)) {
      const match = /^(\d+)(?:[.-]|$)/.exec(name);
      if (match) {
        max = Math.max(max, Number(match[1]));
      }
    }
  } catch {
    max = 0;
  }
  return String(max + 1).padStart(4, "0");
}

export async function writeArtifact(request: ArtifactWriteRequest): Promise<string> {
  const { cwd, kind, extension, content } = request;
  const dir = join(cwd, WORK_DIR, kind);
  const id = await nextArtifactId(dir);
  const path = join(dir, `${id}.${extension}`);
  await writeFile(path, content, "utf8");
  return relative(cwd, path);
}
