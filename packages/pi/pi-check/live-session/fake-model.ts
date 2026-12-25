import { appendFileSync } from "node:fs";
import { Type } from "typebox";
import { Value } from "typebox/value";

const RequestSchema = Type.Object({
  messages: Type.Array(Type.Object({ role: Type.String(), content: Type.Optional(Type.Unknown()) })),
  tools: Type.Optional(Type.Array(Type.Object({ function: Type.Object({ name: Type.String() }) }))),
});

const TOOL_CALLS = [
  { prompt: "Read the note", name: "read", input: { path: "note.txt" } },
  { prompt: "Run the command", name: "run", input: { command: "echo answer $((40 + 2))" } },
  { prompt: "Ask a helper", name: "task", input: { title: "Count the fruit", mission: "Look into the basket" } },
  { prompt: "Look into the basket", name: "read", input: { path: "basket.txt" } },
] as const;

const [requestLog] = process.argv.slice(2);
if (!requestLog) throw new Error("Give the path of the request log");

function formatChunk(delta: object, finishReason: string | null): string {
  const choices = [{ index: 0, delta, finish_reason: finishReason }];
  const chunk = { id: "reply", object: "chat.completion.chunk", created: 1, model: "fake", choices };
  return `data: ${JSON.stringify(chunk)}\n\n`;
}

function streamReply(delta: object, finishReason: string): Response {
  const events = [
    formatChunk({ role: "assistant", ...delta }, null),
    formatChunk({}, finishReason),
    "data: [DONE]\n\n",
  ];
  return new Response(events.join(""), { headers: { "content-type": "text/event-stream" } });
}

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const { messages, tools = [] } = Value.Parse(RequestSchema, await request.json());
    const last = messages.at(-1);
    const lastText = JSON.stringify(last?.content);
    const toolNames = tools.map((tool) => tool.function.name);
    appendFileSync(requestLog, `${JSON.stringify({ role: last?.role, text: lastText, tools: toolNames })}\n`);

    const toolCall = TOOL_CALLS.find(({ prompt }) => lastText.includes(prompt));
    if (last?.role === "user" && toolCall) {
      const call = { name: toolCall.name, arguments: JSON.stringify(toolCall.input) };
      return streamReply(
        { tool_calls: [{ index: 0, id: `call_${toolCall.name}`, type: "function", function: call }] },
        "tool_calls",
      );
    }
    return streamReply({ content: `The model received ${lastText}` }, "stop");
  },
});

console.log(server.port);
