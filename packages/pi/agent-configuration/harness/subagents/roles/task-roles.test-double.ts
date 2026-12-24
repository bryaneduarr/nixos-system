import type { ValueState } from "../../values/value-state.ts";
import type { TaskRoleInput } from "./task-roles.ts";

export const absent: ValueState<never> = { state: "absent" };

export function present<T>(value: T): ValueState<T> {
  return { state: "present", value };
}

export function roleRequest(role: string): TaskRoleInput {
  return { role: present(role), tools: absent, verificationCommands: absent };
}

export function toolRequest(role: string, tools: readonly string[]): TaskRoleInput {
  return { role: present(role), tools: present(tools), verificationCommands: absent };
}
