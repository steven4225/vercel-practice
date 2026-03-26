import { openai } from "@ai-sdk/openai";
import { streamText } from "ai";
import type { CoreMessage, Message } from "ai";
import { AGENT_CONFIG } from "./config";
import { AGENT_SYSTEM_PROMPT } from "./prompt";
import { agentTools } from "./tools";

export function runAgent(messages: CoreMessage[] | Omit<Message, "id">[]) {
  return streamText({
    model: openai(AGENT_CONFIG.chatModel),
    system: AGENT_SYSTEM_PROMPT,
    messages,
    maxSteps: AGENT_CONFIG.maxSteps,
    tools: agentTools
  });
}
