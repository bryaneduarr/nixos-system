export type ValueState<T> = { readonly state: "present"; readonly value: T } | { readonly state: "absent" };

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function readBooleanState(value: unknown): ValueState<boolean> {
  return typeof value === "boolean" ? { state: "present", value } : { state: "absent" };
}

export function readNonEmptyStringState(value: unknown): ValueState<string> {
  return typeof value === "string" && value.length > 0 ? { state: "present", value } : { state: "absent" };
}

export function readNonNegativeNumberState(value: unknown): ValueState<number> {
  return isNonNegativeNumber(value) ? { state: "present", value } : { state: "absent" };
}

export function readNonNegativeNumber(value: unknown): number {
  return isNonNegativeNumber(value) ? value : 0;
}

export function readStringState(value: unknown): ValueState<string> {
  return typeof value === "string" ? { state: "present", value } : { state: "absent" };
}

export function toValueState<T>(value: T | undefined): ValueState<T> {
  return value === undefined ? { state: "absent" } : { state: "present", value };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isUnknownArray(candidate: unknown): candidate is readonly unknown[] {
  return Array.isArray(candidate);
}

export function isObjectRecord(candidate: unknown): candidate is Record<string, unknown> {
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate);
}

export function readObjectValue(candidate: unknown): Record<string, unknown> {
  if (!isObjectRecord(candidate)) throw new Error("Invalid Herdr response");
  return candidate;
}
