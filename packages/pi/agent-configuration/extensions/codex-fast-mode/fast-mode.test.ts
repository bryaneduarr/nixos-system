import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { rainbow } from "pi-powerline-footer/theme.ts";
import { fastModelsFromCache, supportsFastMode } from "./codex-models.ts";
import {
  readSavedPreference,
  stateDirectoryPath,
  stateFilePath,
  useFastModeHome,
} from "./fast-mode-home.test-double.ts";
import { createFastModeRuntime, lastRequest } from "./fast-mode-runtime.test-double.ts";

const PRIORITY_MODELS = new Set(["fast"]);

useFastModeHome();

test("the fast badge uses the high-reasoning rainbow gradient", async () => {
  const harness = createFastModeRuntime();
  harness.emit("session_start");
  await harness.command("on");

  expect(harness.label).toBe("fast");
  expect(harness.status).toBe(rainbow("fast"));
  expect(harness.status).toStartWith("\u001b[38;2;178;129;214m");
  expect(harness.status).toEndWith("\u001b[0m");
});

test("the visible menu toggles priority options without usage notifications", async () => {
  const harness = createFastModeRuntime();
  harness.emit("session_start");
  expect(harness.status).toBeUndefined();
  harness.request();
  expect(lastRequest().fast).toBe(false);
  await harness.command("");
  expect(harness.label).toBe("fast");
  harness.request({ apiKey: "test-key", reasoning: "off", sessionId: "test-session", transport: "sse" });
  expect(lastRequest()).toMatchObject({
    fast: true,
    options: {
      serviceTier: "priority",
      sessionId: "test-session",
      transport: "sse",
      maxTokens: 8192,
    },
  });
  expect(lastRequest().options.reasoningEffort).toBeUndefined();
  harness.emit("session_start");
  expect(harness.label).toBe("fast");
  await harness.command("off");
  harness.request();
  expect(lastRequest().fast).toBe(false);
  harness.select(undefined);
  await harness.command("");
  expect(harness.status).toBeUndefined();
  expect(harness.menuTitle).toBe("Codex fast mode");
  expect(harness.notifications).toEqual([]);
});

test("the shortcut persists both choices across fresh extension instances", async () => {
  const harness = createFastModeRuntime();
  harness.emit("session_start");
  expect(harness.shortcutKey).toBe("ctrl+alt+f");
  await harness.toggle();
  expect(harness.label).toBe("fast");
  expect(harness.status).toContain("\u001b[38;2;");
  expect(readSavedPreference()).toEqual({ enabled: true });

  const nextSession = createFastModeRuntime();
  nextSession.entries.push({ type: "custom", customType: "codex-fast-mode", data: { enabled: false } });
  nextSession.emit("session_start");
  expect(nextSession.label).toBe("fast");
  nextSession.emit("session_tree");
  expect(nextSession.label).toBe("fast");
  nextSession.request();
  expect(lastRequest().fast).toBe(true);
  await nextSession.toggle();
  expect(nextSession.status).toBeUndefined();
  expect(readSavedPreference()).toEqual({ enabled: false });

  const offSession = createFastModeRuntime();
  offSession.entries.push({ type: "custom", customType: "codex-fast-mode", data: { enabled: true } });
  offSession.emit("session_start");
  expect(offSession.status).toBeUndefined();
  offSession.request();
  expect(lastRequest().fast).toBe(false);
});

test("missing or invalid preferences fall back to validated session entries", () => {
  const harness = createFastModeRuntime();
  harness.entries.push({ type: "custom", customType: "codex-fast-mode", data: { enabled: true } });
  harness.entries.push({ type: "custom", customType: "codex-fast-mode", data: { enabled: "false" } });
  harness.emit("session_start");
  expect(harness.label).toBe("fast");

  mkdirSync(stateDirectoryPath());
  writeFileSync(stateFilePath(), "invalid json");
  harness.emit("session_start");
  expect(harness.label).toBe("fast");
  writeFileSync(stateFilePath(), JSON.stringify({ enabled: "true" }));
  harness.entries.length = 0;
  harness.emit("session_start");
  expect(harness.status).toBeUndefined();
});

test("a failed preference write leaves fast mode unchanged", async () => {
  writeFileSync(stateDirectoryPath(), "not a directory");
  const harness = createFastModeRuntime();
  harness.emit("session_start");
  await harness.toggle();
  expect(harness.status).toBeUndefined();
  expect(harness.entries).toEqual([]);
  expect(harness.notifications).toEqual(["Could not save the fast-mode preference. Fast mode was not changed."]);
  harness.request();
  expect(lastRequest().fast).toBe(false);
});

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
