import { randomUUID } from "node:crypto";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { DOT_SEPARATOR } from "../values/text-lines.ts";
import { IMPLEMENT_TASK_ROLE, resolveTaskRole } from "./roles/task-roles.ts";
import { runTask } from "./tasks/run-task.ts";
import type { TaskProgress, TaskProgressLookup } from "./tasks/task-progress.ts";
import type { TaskRequest } from "./tasks/task-request.ts";
import type { TaskResult } from "./tasks/task-result.ts";
import { createTaskProgress, STOPPED_TASK_LABEL } from "./tasks/track-task-progress.ts";

const SUBAGENT_STATUS_COMMAND_NAME = "subagent-status";
const SUBAGENT_STATUS_DESCRIPTION = "Show the status of active subagents";
export const NO_MATCHING_SUBAGENTS_MESSAGE = "No matching subagents.";
const SUBAGENT_CANCEL_COMMAND_NAME = "subagent-cancel";
const SUBAGENT_CANCEL_DESCRIPTION = "Cancel an active subagent by ID";
const SUBAGENT_CANCELLED_MESSAGE = "Subagent cancellation requested.";
export const SUBAGENT_NOT_RUNNING_MESSAGE = "No running subagent with that ID.";

interface ImplementationQueue {
  run<T>(operation: () => Promise<T>): Promise<T>;
}

interface SubagentHandle {
  readonly id: string;
  readonly result: Promise<TaskResult>;
}

export type SubagentProgressListener = (progress: TaskProgress) => void;

export interface SubagentRegistry {
  create(request: TaskRequest, ctx: ExtensionContext, onProgress: SubagentProgressListener): SubagentHandle;
  status(id: string): TaskProgressLookup;
  list(): readonly TaskProgress[];
  cancel(id: string): boolean;
  cancelAll(): void;
  clear(): void;
}

interface SubagentRun {
  readonly controller: AbortController;
  progress: TaskProgress;
  readonly result: Promise<TaskResult>;
}

export function cancelSubagent(registry: SubagentRegistry, id: string): string {
  return registry.cancel(id) ? SUBAGENT_CANCELLED_MESSAGE : SUBAGENT_NOT_RUNNING_MESSAGE;
}

export function createImplementationQueue(): ImplementationQueue {
  let tail: Promise<void> = Promise.resolve();

  return {
    async run<T>(operation: () => Promise<T>): Promise<T> {
      const previous = tail;
      let release = () => {};
      const queued = new Promise<void>((resolve) => {
        release = resolve;
      });
      tail = queued;

      await previous;

      try {
        return await operation();
      } finally {
        release();
      }
    },
  };
}

export function createSubagentRegistry(): SubagentRegistry {
  const implementationQueue = createImplementationQueue();
  const runsById = new Map<string, SubagentRun>();

  const cancel = (id: string): boolean => {
    const run = runsById.get(id);
    if (run === undefined) return false;
    if (run.progress.status !== "running") return false;

    run.controller.abort();
    return true;
  };

  return {
    create(request, ctx, onProgress) {
      const id = randomUUID();
      const controller = new AbortController();
      const resolvedRole = resolveTaskRole(request);
      const progress = createTaskProgress(id, request.title, resolvedRole);
      const execute = () =>
        runTask({
          id,
          request,
          ctx,
          signal: controller.signal,
          onProgress: (nextProgress) => {
            const run = runsById.get(id);
            if (!run) return;

            run.progress = nextProgress;
            onProgress(nextProgress);
          },
        });
      const result =
        resolvedRole.role === IMPLEMENT_TASK_ROLE ? implementationQueue.run(execute) : Promise.resolve().then(execute);

      runsById.set(id, { controller, progress, result });
      onProgress(progress);

      void result.catch(() => {
        const run = runsById.get(id);
        if (!run) return;

        run.progress = {
          ...run.progress,
          currentTask: STOPPED_TASK_LABEL,
          status: "error",
        };
      });

      return { id, result };
    },
    status(id) {
      const run = runsById.get(id);
      if (!run) return { found: false };

      return { found: true, progress: run.progress };
    },
    list() {
      return [...runsById.values()].map((run) => run.progress);
    },
    cancel,
    cancelAll() {
      for (const id of runsById.keys()) {
        cancel(id);
      }
    },
    clear() {
      for (const id of runsById.keys()) {
        cancel(id);
      }
      runsById.clear();
    },
  };
}

export function formatSubagentRuns(runs: readonly TaskProgress[]): string {
  if (runs.length === 0) return NO_MATCHING_SUBAGENTS_MESSAGE;

  return runs.map((run) => [run.id, run.title, run.status, run.currentTask].join(DOT_SEPARATOR)).join("\n");
}

export function selectSubagentRuns(registry: SubagentRegistry, requestedId: string): readonly TaskProgress[] {
  if (requestedId === "") return registry.list();

  const lookup = registry.status(requestedId);
  return lookup.found ? [lookup.progress] : [];
}

export function installSubagentEvents(pi: ExtensionAPI): void {
  pi.on("session_start", () => subagentRegistry.clear());
  pi.on("session_shutdown", () => subagentRegistry.cancelAll());
}

export function registerSubagentCancelCommand(pi: ExtensionAPI): void {
  pi.registerCommand(SUBAGENT_CANCEL_COMMAND_NAME, {
    description: SUBAGENT_CANCEL_DESCRIPTION,
    handler: async (args, ctx) => {
      ctx.ui.notify(cancelSubagent(subagentRegistry, args.trim()), "info");
    },
  });
}

export function registerSubagentStatusCommand(pi: ExtensionAPI): void {
  pi.registerCommand(SUBAGENT_STATUS_COMMAND_NAME, {
    description: SUBAGENT_STATUS_DESCRIPTION,
    handler: async (args, ctx) => {
      const runs = selectSubagentRuns(subagentRegistry, args.trim());
      ctx.ui.notify(formatSubagentRuns(runs), "info");
    },
  });
}

export const subagentRegistry: SubagentRegistry = createSubagentRegistry();
