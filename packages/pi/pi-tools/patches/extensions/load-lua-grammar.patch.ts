import { join } from "node:path";
import { readPackagePath, replaceOnce } from "../source-edit.ts";

const BROKEN_LUA_ENTRY = '  ".lua":    { pkg: "tree-sitter-wasms", wasm: "out/tree-sitter-lua.wasm" },';
const WORKING_LUA_ENTRY =
  '  ".lua":    { pkg: "@tree-sitter-grammars/tree-sitter-lua", wasm: "tree-sitter-lua.wasm" },';

const packagePath = readPackagePath();

replaceOnce(join(packagePath, "src/grammar.ts"), BROKEN_LUA_ENTRY, WORKING_LUA_ENTRY);
