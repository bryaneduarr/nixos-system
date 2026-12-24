import { join } from "node:path";
import { INPUT_CARD_RENDERER_KEY } from "../../../agent-configuration/harness/transcript/pi-hook-keys.ts";
import { readPackagePath, replaceOnce } from "../source-edit.ts";

const EDITOR_RENDER_START = "      editor.render = (width: number): string[] => {\n";
const EDITOR_RENDER_WITH_INPUT_CARD = [
  EDITOR_RENDER_START,
  `        const renderInputCard = Reflect.get(globalThis, "${INPUT_CARD_RENDERER_KEY}");\n`,
  '        if (typeof renderInputCard === "function") return renderInputCard(width, originalRender);\n',
].join("");

const packagePath = readPackagePath();
replaceOnce(join(packagePath, "index.ts"), EDITOR_RENDER_START, EDITOR_RENDER_WITH_INPUT_CARD);
