import { expect, test } from "bun:test";
import { runApprovedCommand } from "./approved-command.ts";
import { absent, present, roleRequest, toolRequest } from "./task-roles.test-double.ts";
import { resolveTaskRole } from "./task-roles.ts";
import { buildTaskSystemPrompt } from "./task-system-prompt.ts";

test("omitting the role keeps the generic task defaults", () => {
  const role = resolveTaskRole({ role: absent, tools: absent, verificationCommands: absent });

  expect(role.role).toBe("task");
  expect(role.tools).toEqual(["read", "grep", "find", "ls"]);

  const customTools = resolveTaskRole({
    role: absent,
    tools: present(["edit", "bash"]),
    verificationCommands: absent,
  });
  expect(customTools.tools).toEqual(["edit", "bash"]);
});

test("roles select different default tools", () => {
  const explore = resolveTaskRole(roleRequest("explore"));
  const implement = resolveTaskRole(roleRequest("implement"));
  const verify = resolveTaskRole(roleRequest("verify"));

  expect(explore.tools).toEqual(["read", "grep", "find", "ls"]);
  expect(implement.tools).toContain("edit");
  expect(implement.tools).toContain("write");
  expect(verify.tools).not.toContain("edit");
  expect(verify.tools).not.toContain("write");
  expect(verify.tools).not.toContain("bash");
});

test("role overrides reject tools that exceed the role", () => {
  expect(() => resolveTaskRole(toolRequest("explore", ["read", "edit"]))).toThrow(
    'Role "explore" cannot use tool(s): edit.',
  );
  expect(() => resolveTaskRole(toolRequest("verify", ["read", "bash"]))).toThrow(
    'Role "verify" cannot use tool(s): bash.',
  );
  expect(() => resolveTaskRole(roleRequest("unknown"))).toThrow("Unknown task role: unknown");
});

test("the generic task role keeps the legacy system prompt", () => {
  const role = resolveTaskRole({ role: absent, tools: absent, verificationCommands: absent });

  expect(buildTaskSystemPrompt(role)).toContain(
    "End with status, summary, findings, files_changed, and errors sections.",
  );
});

test("each role prompt carries its own instruction", () => {
  const explore = resolveTaskRole(roleRequest("explore"));
  const implement = resolveTaskRole(roleRequest("implement"));
  const verify = resolveTaskRole(roleRequest("verify"));

  expect(buildTaskSystemPrompt(explore)).toContain("Do not edit files or run commands.");
  expect(buildTaskSystemPrompt(implement)).toContain("remaining risks");
  expect(buildTaskSystemPrompt(verify)).toContain(
    "If a check fails, stop and report the failure without repairing it.",
  );
});

test("implementation and verification commands use an exact allowlist", async () => {
  const command = "printf approved";
  const cwd = process.cwd();

  const absentSignal = { state: "absent" } as const;
  const allowed = await runApprovedCommand({ approvedCommands: [command], command, cwd, signal: absentSignal });
  const deniedCommand = `${command}; printf changed`;
  const denied = await runApprovedCommand({
    approvedCommands: [command],
    command: deniedCommand,
    cwd,
    signal: absentSignal,
  });

  expect(allowed.text).toContain("approved");
  expect(allowed.isError).toBe(false);
  expect(denied.text).toBe("Blocked: command is not on the approved list.");
  expect(denied.isError).toBe(true);
});

test("long check output keeps the failures at its end", async () => {
  const command = "seq 1 5000; echo 2 tests failed; exit 1";
  const signal = { state: "absent" } as const;
  const outcome = await runApprovedCommand({ approvedCommands: [command], command, cwd: process.cwd(), signal });

  expect(outcome.exitCode).toBe(1);
  expect(outcome.text).toContain("2 tests failed\n");
  expect(outcome.text).toEndWith("[output truncated]");
});
