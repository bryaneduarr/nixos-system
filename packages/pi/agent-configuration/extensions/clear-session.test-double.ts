import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export function asExtensionApi(fake: object): ExtensionAPI {
  return fake as ExtensionAPI;
}
