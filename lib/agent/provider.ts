import { createOpenAI, type OpenAIProvider } from "@ai-sdk/openai";
import { getAgentEnv } from "./env";

let cachedProvider: OpenAIProvider | null = null;
let modelCheckPromise: Promise<void> | null = null;
let modelCheckDone = false;

// Provider singleton:
// reuse one initialized client per process to avoid repeated setup overhead.
export function getOpenAIProvider() {
  if (cachedProvider) return cachedProvider;

  const env = getAgentEnv();
  cachedProvider = createOpenAI({
    apiKey: env.OPENAI_API_KEY,
    baseURL: env.OPENAI_BASE_URL || undefined,
    compatibility: env.OPENAI_BASE_URL ? "compatible" : "strict"
  });
  return cachedProvider;
}

export function getChatModelId() {
  return getAgentEnv().OPENAI_CHAT_MODEL;
}

export function getEmbeddingModelId() {
  return getAgentEnv().OPENAI_EMBEDDING_MODEL;
}

function resolveModelsUrl() {
  const env = getAgentEnv();
  const base = env.OPENAI_BASE_URL?.replace(/\/+$/, "");
  return base ? `${base}/models` : "https://api.openai.com/v1/models";
}

// One-time preflight check to fail fast with clear diagnostics
// when model names do not match the configured provider.
export async function ensureModelConfigReady() {
  // Fast-path when preflight already passed.
  if (modelCheckDone) return;
  // Deduplicate concurrent checks during burst requests.
  if (modelCheckPromise) return modelCheckPromise;

  modelCheckPromise = (async () => {
    const env = getAgentEnv();
    if (env.OPENAI_SKIP_MODEL_CHECK) {
      modelCheckDone = true;
      return;
    }

    const response = await fetch(resolveModelsUrl(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${env.OPENAI_API_KEY}`
      }
    });
    // If provider auth/baseURL is wrong, fail with actionable context.
    if (!response.ok) {
      const body = await response.text();
      throw new Error(
        `Provider model preflight failed (${response.status}). Check OPENAI_BASE_URL/OPENAI_API_KEY. Body: ${body.slice(0, 300)}`
      );
    }

    const payload = (await response.json()) as { data?: Array<{ id?: string }> };
    const ids = (payload.data ?? [])
      .map((item) => item.id)
      .filter((item): item is string => typeof item === "string" && item.length > 0);

    if (ids.length === 0) {
      throw new Error("Provider model preflight returned empty model list.");
    }

    // Validate both configured chat + embedding model ids against provider inventory.
    const missing: string[] = [];
    if (!ids.includes(env.OPENAI_CHAT_MODEL)) missing.push(`chat=${env.OPENAI_CHAT_MODEL}`);
    if (!ids.includes(env.OPENAI_EMBEDDING_MODEL))
      missing.push(`embedding=${env.OPENAI_EMBEDDING_MODEL}`);

    if (missing.length > 0) {
      const sample = ids.slice(0, 20).join(", ");
      throw new Error(
        `Configured model not found in provider /models: ${missing.join(", ")}. Available sample: ${sample}.`
      );
    }

    modelCheckDone = true;
  })();

  try {
    await modelCheckPromise;
  } finally {
    if (!modelCheckDone) modelCheckPromise = null;
  }
}
