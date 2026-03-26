import { runAgent } from "../../../lib/agent/runtime";
import type { CoreMessage, Message } from "ai";

export const maxDuration = 30;

export async function POST(req: Request) {
  const body = (await req.json()) as { messages: CoreMessage[] | Omit<Message, "id">[] };
  const result = runAgent(body.messages);

  return result.toDataStreamResponse();
}
