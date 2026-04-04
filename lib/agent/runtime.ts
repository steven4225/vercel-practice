import { streamText } from "ai";
import type { CoreMessage, Message } from "ai";
import { AGENT_CONFIG } from "./config";
import { AGENT_SYSTEM_PROMPT } from "./prompt";
import { ensureModelConfigReady, getChatModelId, getOpenAIProvider } from "./provider";
import { agentTools } from "./tools";

// Agent runtime composition root:
// wires model provider, prompt, tool registry and loop limits in one place.
export async function runAgent(messages: CoreMessage[] | Omit<Message, "id">[]) {
  // Fail fast on provider/model misconfiguration before starting a streamed response.
  await ensureModelConfigReady();
  const openai = getOpenAIProvider();
  return streamText({
    // Model id comes from env config; provider can be OpenAI or compatible gateway.
    model: openai(getChatModelId()),
    system: AGENT_SYSTEM_PROMPT,
    messages,
    // Guardrail for runaway tool loops.
    maxSteps: AGENT_CONFIG.maxSteps,
    // Capability boundary exposed to model.
    tools: agentTools
  });
}
