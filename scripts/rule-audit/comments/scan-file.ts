import { scanCss, scanHashConfig, scanIni, scanKdl, scanMarkdown, scanNothing, scanSlashCss } from "./scan-config.ts";
import { scanJq } from "./scan-jq.ts";
import { scanLua } from "./scan-lua.ts";
import { scanNix } from "./scan-nix.ts";
import { scanScript } from "./scan-script.ts";
import { scanShell } from "./scan-shell.ts";
import type { Comment, ScannedSource, ScanSource } from "./scanned-source.ts";

const SCANNERS: readonly (readonly [RegExp, ScanSource])[] = [
  [/\.(ts|tsx|mts|cts|js|mjs|cjs|jsx|json|jsonc)$|\.luarc\.json$/, scanScript],
  [/\.nix$/, scanNix],
  [/\.(sh|bash|zsh|fish|envrc)$/, scanShell],
  [/\.lua$/, scanLua],
  [/\.kdl$/, scanKdl],
  [/\.css$/, scanCss],
  [/\.(scss|rasi)$/, scanSlashCss],
  [/\.jq$/, scanJq],
  [/\.(ini|editorconfig|gitconfig)$/, scanIni],
  [/\.(md|html|svg|xml)$/, scanMarkdown],
  [/\.(toml|ya?ml|conf|cfg|desktop|service)$|(^|\/)\.[\w-]+(ignore|attributes|config|rc)$/, scanHashConfig],
];

const SHEBANG = /^#!.*(sh|bash|zsh|fish)\b/;

const TOOL_COMMENTS: readonly RegExp[] = [
  /^#\s*shellcheck\s+\w+=/,
  /^#\s*(syntax\s*=|nosemgrep|deadnix: skip|shfmt:|vim?:|-\*-)/,
  /^#(compdef|autoload)\b/,
  /^(\/\/|\/\*)\s*(biome-ignore|@ts-expect-error|@ts-check|@ts-ignore|@ts-nocheck)/,
  /^\/\/\/\s*<reference/,
  /^\/\*\s*(bash|sh|lua|css|kdl|toml|json|ini)\s*\*\/$/,
  /^---@/,
  /^--\s*(stylua: ignore|vim?:)/,
];

export function scanFile(path: string, text: string): ScannedSource {
  const scanner = SCANNERS.find(([pattern]) => pattern.test(path));
  if (scanner !== undefined) return scanner[1](text);
  return SHEBANG.test(text) ? scanShell(text) : scanNothing(text);
}

export function isToolComment(comment: Comment): boolean {
  const isShebang = comment.start === 0 && comment.text.startsWith("#!");
  return isShebang || TOOL_COMMENTS.some((pattern) => pattern.test(comment.text));
}
