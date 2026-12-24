import { setTimeout as delay } from "node:timers/promises";
import { runAgents } from "./command/run-agents.ts";
import { readUsageSnapshot } from "./providers/usage-snapshot.ts";

const exitCode = await runAgents({
  argv: process.argv.slice(2),
  environment: process.env,
  stdin: process.stdin,
  stdout: process.stdout,
  stderr: process.stderr,
  signals: process,
  wait: delay,
  readUsageSnapshot,
});
process.exit(exitCode);
