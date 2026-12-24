import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { canonicalDirectory } from "../registry/registry-directory.ts";

const SUBDIRECTORY_PREFIX = "./";
const BROWSE_CHOICE = "Browse directories";
const ENTER_PATH_CHOICE = "Enter path";
const USE_DIRECTORY_CHOICE = "Use this directory";
const PARENT_DIRECTORY_CHOICE = "..";
const PROJECT_PROMPT_TITLE = "Which project? Choose a folder";
const PROJECT_DIRECTORY_INPUT_TITLE = "Project directory";

export interface ProjectPickerContext {
  readonly cwd: string;
  readonly ui: Pick<ExtensionUIContext, "input" | "select">;
}

export type ProjectSelection = { readonly selected: true; readonly path: string } | { readonly selected: false };

export interface ProjectSource {
  readonly projects: () => Promise<readonly string[]>;
}

function listedDirectory(choice: string, cwd: string): string {
  return choice === PARENT_DIRECTORY_CHOICE ? dirname(cwd) : join(cwd, choice.slice(SUBDIRECTORY_PREFIX.length));
}

async function browseProjectDirectories(ctx: ProjectPickerContext): Promise<ProjectSelection> {
  let cwd = await canonicalDirectory(ctx.cwd, ctx.cwd);
  while (true) {
    const children = (await readdir(cwd, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    const choice = await ctx.ui.select(cwd, [
      USE_DIRECTORY_CHOICE,
      ENTER_PATH_CHOICE,
      PARENT_DIRECTORY_CHOICE,
      ...children.map((name) => `${SUBDIRECTORY_PREFIX}${name}`),
    ]);
    if (!choice) return { selected: false };
    if (choice === USE_DIRECTORY_CHOICE) return { selected: true, path: cwd };
    if (choice === ENTER_PATH_CHOICE) {
      const path = await ctx.ui.input(PROJECT_DIRECTORY_INPUT_TITLE, cwd);
      if (path === undefined) continue;
      if (!path.trim()) continue;
      cwd = await canonicalDirectory(path, cwd);
    } else {
      cwd = await canonicalDirectory(listedDirectory(choice, cwd), cwd);
    }
  }
}

export async function selectProject(ctx: ProjectPickerContext, registry: ProjectSource): Promise<ProjectSelection> {
  const currentProject = await canonicalDirectory(ctx.cwd, ctx.cwd);
  const paths = [...new Set([currentProject, ...(await registry.projects())])];
  const choice = await ctx.ui.select(PROJECT_PROMPT_TITLE, [BROWSE_CHOICE, ENTER_PATH_CHOICE, ...paths]);
  if (!choice) return { selected: false };
  if (choice === BROWSE_CHOICE) return browseProjectDirectories(ctx);
  if (choice === ENTER_PATH_CHOICE) {
    const path = await ctx.ui.input(PROJECT_DIRECTORY_INPUT_TITLE, ctx.cwd);
    if (path === undefined) return { selected: false };
    if (!path.trim()) return { selected: false };
    return { selected: true, path: await canonicalDirectory(path, ctx.cwd) };
  }
  return { selected: true, path: await canonicalDirectory(choice, ctx.cwd) };
}
