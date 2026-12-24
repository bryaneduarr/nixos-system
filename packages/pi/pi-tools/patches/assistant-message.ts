import { join } from "node:path";

export const MODULAR_COMPONENT_CLASS = "export class AssistantMessageComponent extends Container {";
export const BUNDLED_COMPONENT_DECLARATION = 'var OSC133_ZONE_START="\\x1B]133;A\\x07"';

export function assistantMessagePath(packagePath: string): string {
  return join(packagePath, "dist/modes/interactive/components/assistant-message.js");
}
