import { join } from "node:path";
import { findBundledChunkContaining, readPackagePath, replaceOnce } from "../source-edit.ts";

const MODULAR_INDICATOR = [
  "            scrollToEndIndicator: () => {",
  '                const shortcut = keyDisplayText("tui.altScreen.bottom");',
  `                const label = \` \u2193 Jump to latest message\${shortcut ? \` \u00b7 \${shortcut}\` : ""} \`;`,
  '                return theme.bg("selectedBg", theme.fg("text", label));',
  "            },",
  "",
].join("\n");

const BUNDLED_INDICATOR = [
  "scrollToEndIndicator:()=>{",
  'let shortcut=keyDisplayText("tui.altScreen.bottom"),',
  `label=\` \\u2193 Jump to latest message\${shortcut?\` \\xB7 \${shortcut}\`:""} \`;`,
  'return theme.bg("selectedBg",theme.fg("text",label))},',
].join("");

const packagePath = readPackagePath();

replaceOnce(join(packagePath, "dist/modes/interactive/tui-renderer.js"), MODULAR_INDICATOR, "");
replaceOnce(findBundledChunkContaining(packagePath, BUNDLED_INDICATOR), BUNDLED_INDICATOR, "");
