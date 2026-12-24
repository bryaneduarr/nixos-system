import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { z } from "zod";
import type { PlanReport, ProviderId, ProviderUsage, UsageWindow } from "./provider-usage.ts";

const HTTP_SUCCESS_MIN_STATUS = 200;
const HTTP_SUCCESS_MAX_STATUS = 299;
const HTTP_UNAUTHORIZED_STATUS = 401;
const HTTP_FORBIDDEN_STATUS = 403;
const REQUEST_TIMEOUT_MILLISECONDS = 15_000;

interface ProviderHttpResponse {
  readonly status: number;
  readonly json: () => Promise<unknown>;
}

export interface ProviderHttpRequestOptions {
  readonly headers: Readonly<Record<string, string>>;
}

export type FetchProviderUrl = (url: string, options: ProviderHttpRequestOptions) => Promise<ProviderHttpResponse>;

export interface ProviderEnvironment {
  readonly homeDirectory: string;
  readonly now: Date;
  readonly fetchUrl: FetchProviderUrl;
}

export type ProviderLogin =
  | {
      readonly state: "signed-in";
      readonly headers: ProviderHttpRequestOptions["headers"];
      readonly plan: PlanReport;
    }
  | { readonly state: "not-signed-in" }
  | { readonly state: "login-expired" }
  | { readonly state: "unreadable" };

export interface UsageProvider<Body> {
  readonly id: ProviderId;
  readonly usageName: string;
  readonly loginRelativePath: string;
  readonly usageUrl: string;
  readonly signInMessage: string;
  readonly loginExpiredMessage: string;
  readonly loginUnreadableMessage: string;
  readonly bodySchema: z.ZodType<Body>;
  readonly classifyLogin: (rawLogin: unknown, now: Date) => ProviderLogin;
  readonly buildWindows: (body: Body) => readonly UsageWindow[];
}

type LoginFileRead =
  | { readonly state: "read"; readonly rawLogin: unknown }
  | { readonly state: "missing" }
  | { readonly state: "unreadable" };

type HttpStatusClass =
  | { readonly state: "rejected-login" }
  | { readonly state: "http-error"; readonly status: number }
  | { readonly state: "success" };

type UsageRequest<Body> =
  | Exclude<HttpStatusClass, { readonly state: "success" }>
  | { readonly state: "received"; readonly body: Body }
  | { readonly state: "network-error" }
  | { readonly state: "malformed-body" };

export async function requestProviderUsage<Body>(
  provider: UsageProvider<Body>,
  environment: ProviderEnvironment,
): Promise<ProviderUsage> {
  const login = await readLogin(provider, environment);
  switch (login.state) {
    case "not-signed-in":
      return { status: "not-signed-in", provider: provider.id, message: provider.signInMessage };
    case "login-expired":
      return { status: "login-expired", provider: provider.id, message: provider.loginExpiredMessage };
    case "unreadable":
      return { status: "error", provider: provider.id, message: provider.loginUnreadableMessage };
    case "signed-in": {
      const request = await requestUsageBody(provider, environment.fetchUrl, login.headers);
      return describeUsageRequest(provider, request, login.plan);
    }
    default:
      return login satisfies never;
  }
}

async function readLogin<Body>(
  provider: UsageProvider<Body>,
  environment: ProviderEnvironment,
): Promise<ProviderLogin> {
  const file = await readLoginFile(join(environment.homeDirectory, provider.loginRelativePath));
  if (file.state === "missing") return { state: "not-signed-in" };
  if (file.state === "unreadable") return { state: "unreadable" };
  return provider.classifyLogin(file.rawLogin, environment.now);
}

async function readLoginFile(loginPath: string): Promise<LoginFileRead> {
  try {
    return { state: "read", rawLogin: JSON.parse(await readFile(loginPath, "utf8")) };
  } catch (error) {
    const isMissingFile = error instanceof Error && "code" in error && error.code === "ENOENT";
    return { state: isMissingFile ? "missing" : "unreadable" };
  }
}

async function requestUsageBody<Body>(
  provider: UsageProvider<Body>,
  fetchUrl: FetchProviderUrl,
  headers: ProviderHttpRequestOptions["headers"],
): Promise<UsageRequest<Body>> {
  try {
    const response = await fetchUrl(provider.usageUrl, { headers });
    const statusClass = classifyHttpStatus(response.status);
    return statusClass.state === "success" ? await parseUsageBody(provider.bodySchema, response) : statusClass;
  } catch {
    return { state: "network-error" };
  }
}

async function parseUsageBody<Body>(
  bodySchema: z.ZodType<Body>,
  response: ProviderHttpResponse,
): Promise<UsageRequest<Body>> {
  try {
    const parsedBody = bodySchema.safeParse(await response.json());
    return parsedBody.success ? { state: "received", body: parsedBody.data } : { state: "malformed-body" };
  } catch {
    return { state: "malformed-body" };
  }
}

function describeUsageRequest<Body>(
  provider: UsageProvider<Body>,
  request: UsageRequest<Body>,
  plan: PlanReport,
): ProviderUsage {
  const { id, usageName } = provider;
  const buildError = (message: string): ProviderUsage => ({ status: "error", provider: id, message });
  switch (request.state) {
    case "received":
      return { status: "ok", provider: id, plan, windows: provider.buildWindows(request.body) };
    case "rejected-login":
      return { status: "login-expired", provider: id, message: provider.loginExpiredMessage };
    case "http-error":
      return buildError(`${usageName} usage request failed with HTTP ${request.status}.`);
    case "network-error":
      return buildError(`${usageName} usage could not be fetched because the usage endpoint was unreachable.`);
    case "malformed-body":
      return buildError(`${usageName} usage response did not match the expected format.`);
    default:
      return request satisfies never;
  }
}

export function classifyHttpStatus(status: number): HttpStatusClass {
  const isRejectedLogin = status === HTTP_UNAUTHORIZED_STATUS || status === HTTP_FORBIDDEN_STATUS;
  const isSuccess = status >= HTTP_SUCCESS_MIN_STATUS && status <= HTTP_SUCCESS_MAX_STATUS;
  if (isRejectedLogin) return { state: "rejected-login" };
  return isSuccess ? { state: "success" } : { state: "http-error", status };
}

export async function fetchProviderUrlWithBun(
  url: string,
  options: ProviderHttpRequestOptions,
): Promise<ProviderHttpResponse> {
  const response = await fetch(url, {
    method: "GET",
    headers: options.headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
  });
  return { status: response.status, json: () => response.json() };
}
