import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { createSessionRegistry, type SessionRegistry } from "../registry/session-registry.ts";
import { PI_MANAGED_SESSION_VARIABLE } from "../session-environment.ts";

const MANAGED_SESSION_ARGUMENT_PREFIX = `${PI_MANAGED_SESSION_VARIABLE}=`;

export function createRegistryIn(root: string): SessionRegistry {
  return createSessionRegistry(join(root, randomUUID()));
}

export function managedSessionToken(args: readonly string[]): string {
  const argument = args.find((candidate) => candidate.startsWith(MANAGED_SESSION_ARGUMENT_PREFIX));
  if (argument === undefined) throw new Error("Missing managed session environment argument");
  return argument.slice(MANAGED_SESSION_ARGUMENT_PREFIX.length);
}
