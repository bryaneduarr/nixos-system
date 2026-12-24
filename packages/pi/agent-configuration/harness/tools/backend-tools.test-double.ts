import type { BackendToolExecutor } from "./backend-tools.ts";
import { toTextToolResult } from "./tool-result.ts";

export interface RecordedBackendCall {
  readonly toolName: string;
  readonly toolArguments: unknown;
}

export function createBackendExecutor(
  answers: Readonly<Record<string, string>>,
  calls: RecordedBackendCall[] = [],
): BackendToolExecutor {
  return {
    async executeTool(toolName, toolArguments) {
      calls.push({ toolName, toolArguments });
      const answer = answers[toolName];
      return {
        toolCall: { type: "toolCall", id: "nested", name: toolName, arguments: {} },
        result: toTextToolResult(answer ?? `Tool ${toolName} not found`),
        isError: answer === undefined,
      };
    },
  };
}
