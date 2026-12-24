import { describe, expect, test } from "bun:test";
import { convertUsedToRemainingPercent } from "./provider-usage.ts";
import { classifyHttpStatus, fetchProviderUrlWithBun } from "./request-provider-usage.ts";

describe("classifyHttpStatus", () => {
  test.each([401, 403])("classifies HTTP %i as a rejected login", (status) => {
    expect(classifyHttpStatus(status)).toEqual({ state: "rejected-login" });
  });

  test.each([200, 204, 299])("classifies HTTP %i as a success", (status) => {
    expect(classifyHttpStatus(status)).toEqual({ state: "success" });
  });

  test.each([199, 300, 404, 500])("classifies HTTP %i as an HTTP error with its status", (status) => {
    expect(classifyHttpStatus(status)).toEqual({ state: "http-error", status });
  });
});

describe("convertUsedToRemainingPercent", () => {
  test.each([
    { description: "nothing used", usedPercent: 0, percentRemaining: 100 },
    { description: "part of the window used", usedPercent: 25, percentRemaining: 75 },
    { description: "everything used", usedPercent: 100, percentRemaining: 0 },
    { description: "more than everything used", usedPercent: 120, percentRemaining: 0 },
    { description: "a negative amount used", usedPercent: -10, percentRemaining: 100 },
  ])("reports $percentRemaining percent remaining when $description", ({ usedPercent, percentRemaining }) => {
    expect(convertUsedToRemainingPercent(usedPercent)).toBe(percentRemaining);
  });
});

const FICTIONAL_TOKEN = "example-token";
const REJECTED_PATH = "/rejected";

function answerRequest(request: Request): Response {
  if (new URL(request.url).pathname === REJECTED_PATH) {
    return Response.json({}, { status: 401 });
  }
  return Response.json({ method: request.method, authorization: request.headers.get("authorization") });
}

async function withFakeServer(run: (baseUrl: string) => Promise<void>): Promise<void> {
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: answerRequest });
  try {
    await run(`http://127.0.0.1:${server.port}`);
  } finally {
    server.stop(true);
  }
}

describe("fetchProviderUrlWithBun", () => {
  test("sends a GET request with the given headers and reads the JSON body", async () => {
    await withFakeServer(async (baseUrl) => {
      const response = await fetchProviderUrlWithBun(`${baseUrl}/usage`, {
        headers: { Authorization: `Bearer ${FICTIONAL_TOKEN}` },
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ method: "GET", authorization: `Bearer ${FICTIONAL_TOKEN}` });
    });
  });

  test("returns error statuses instead of rejecting", async () => {
    await withFakeServer(async (baseUrl) => {
      const response = await fetchProviderUrlWithBun(`${baseUrl}${REJECTED_PATH}`, { headers: {} });

      expect(response.status).toBe(401);
    });
  });

  test("rejects when nothing listens at the address", async () => {
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: answerRequest });
    const closedUrl = `http://127.0.0.1:${server.port}/usage`;
    server.stop(true);

    await expect(fetchProviderUrlWithBun(closedUrl, { headers: {} })).rejects.toThrow();
  });
});
