import { expect, test } from "bun:test";
import { fastModelsFromCache, supportsFastMode } from "./codex-models.ts";
import { useFastModeHome } from "./fast-mode-home.test-double.ts";
import { createFastModeRuntime } from "./fast-mode-runtime.test-double.ts";
import { lastRequest } from "./fast-mode-stream.test-double.ts";

const PRIORITY_MODELS = new Set(["fast"]);

test("the model cache keeps only models with a priority service tier", () => {
  for (const value of [null, {}, { models: null }, { models: [null, 2, {}] }]) {
    expect(fastModelsFromCache(value).size).toBe(0);
  }
  const models = fastModelsFromCache({
    models: [
      { slug: "fast", service_tiers: [null, { id: "priority" }] },
      { slug: "slow", service_tiers: [{ id: "default" }] },
    ],
  });
  expect([...models]).toEqual(["fast"]);
});

test("fast mode applies only to priority-capable models on the Codex Responses API", () => {
  const codexResponses = { provider: "openai-codex", api: "openai-codex-responses" };
  expect(supportsFastMode({ ...codexResponses, id: "fast" }, PRIORITY_MODELS)).toBe(true);
  expect(supportsFastMode({ ...codexResponses, id: "slow" }, PRIORITY_MODELS)).toBe(false);
  expect(supportsFastMode({ ...codexResponses, provider: "openai", id: "fast" }, PRIORITY_MODELS)).toBe(false);
  expect(supportsFastMode({ ...codexResponses, api: "openai-responses", id: "fast" }, PRIORITY_MODELS)).toBe(false);
});

useFastModeHome();

test("unsupported models never request priority, even with a saved on preference", async () => {
  const harness = createFastModeRuntime();
  harness.emit("session_start");
  await harness.command("on");
  harness.ctx.model.id = "unsupported";
  harness.emit("model_select");
  expect(harness.status).toBeUndefined();
  harness.request();
  expect(lastRequest().fast).toBe(false);
  harness.ctx.model.id = "test-fast-model";
  harness.emit("model_select");
  expect(harness.label).toBe("fast");
  harness.ctx.model.id = "unsupported";
  harness.emit("model_select");
  await harness.toggle();
  await harness.command("on");
  expect(harness.entries.at(-1)).toMatchObject({ data: { enabled: false } });
  harness.ctx.model.id = "test-fast-model";
  harness.emit("model_select");
  expect(harness.status).toBeUndefined();
  await harness.command("invalid");
  expect(harness.status).toBeUndefined();
  harness.entries.length = 0;
  harness.emit("session_tree");
  expect(harness.status).toBeUndefined();
});
