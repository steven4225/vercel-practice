import type { CoreMessage, Message } from "ai";
import { runAgent } from "../../../lib/agent/runtime";

// Route Handler execution budget (seconds) on serverless runtime.
export const maxDuration = 30;

// Incoming API payload contract.
// `Omit<Message, "id">` matches UI messages that may not carry server-side ids yet.
type ChatBody = {
  messages: CoreMessage[] | Omit<Message, "id">[];
};

// Centralized error response shape so frontend can reliably parse failures.
function toErrorResponse(message: string, status = 500) {
  return Response.json(
    {
      error: message,
      hint: "Check OPENAI_BASE_URL/OPENAI_CHAT_MODEL/OPENAI_EMBEDDING_MODEL or set OPENAI_SKIP_MODEL_CHECK=true temporarily."
    },
    { status }
  );
}

export async function POST(req: Request) {
  try {
    // 1) Parse request body (async I/O).
    const body = (await req.json()) as Partial<ChatBody>;
    // 2) Validate shape early to avoid deep runtime errors later.
    if (!Array.isArray(body.messages)) {
      return toErrorResponse("Invalid request body: messages must be an array.", 400);
    }

    // 3) Delegate business flow to runtime composition root.
    const result = await runAgent(body.messages);
    // 4) Stream model/tool output back to client.
    return result.toDataStreamResponse();
  } catch (error) {
    // 5) Convert unexpected exceptions into structured, debuggable API errors.
    const message = error instanceof Error ? error.message : "Unknown chat error";
    return toErrorResponse(message, 500);
  }
}
