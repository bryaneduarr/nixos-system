import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Type } from "typebox";
import { Value } from "typebox/value";

const CODEX_PROVIDER = "openai-codex";
export const CODEX_RESPONSES_API = "openai-codex-responses";
export const PRIORITY_SERVICE_TIER = "priority";
const FALLBACK_FAST_MODELS: readonly string[] = ["gpt-5.4", "gpt-5.5"];

const ModelsCacheSchema = Type.Object({
  models: Type.Array(Type.Unknown(), { description: "Cached model entries, each validated on its own." }),
});

const CachedModelSchema = Type.Object({
  slug: Type.String({ description: "Model identifier used by Codex." }),
  service_tiers: Type.Array(Type.Unknown(), { description: "Service tiers, each validated on its own." }),
});

const PriorityServiceTierSchema = Type.Object({
  id: Type.Literal(PRIORITY_SERVICE_TIER, { description: "Identifier of the priority service tier." }),
});

export interface ModelIdentity {
  readonly provider: string;
  readonly api: string;
  readonly id: string;
}

export function fastModelsFromCache(value: unknown): Set<string> {
  const models = new Set<string>();
  if (!Value.Check(ModelsCacheSchema, value)) return models;

  for (const model of value.models) {
    if (!Value.Check(CachedModelSchema, model)) continue;
    const hasPriorityTier = model.service_tiers.some((tier) => Value.Check(PriorityServiceTierSchema, tier));
    if (hasPriorityTier) models.add(model.slug);
  }

  return models;
}

export function loadFastModels(): Set<string> {
  const codexDirectory = process.env.CODEX_HOME || join(homedir(), ".codex");

  try {
    const cache: unknown = JSON.parse(readFileSync(join(codexDirectory, "models_cache.json"), "utf8"));
    return fastModelsFromCache(cache);
  } catch {
    return new Set(FALLBACK_FAST_MODELS);
  }
}

export function supportsFastMode(model: ModelIdentity, fastModels: Set<string>): boolean {
  return model.provider === CODEX_PROVIDER && model.api === CODEX_RESPONSES_API && fastModels.has(model.id);
}
