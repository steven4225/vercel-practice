type AgentEnv = {
  OPENAI_API_KEY: string;
  OPENAI_BASE_URL?: string;
  OPENAI_CHAT_MODEL: string;
  OPENAI_EMBEDDING_MODEL: string;
  OPENAI_SKIP_MODEL_CHECK: boolean;
};

// Reads raw env value and trims whitespace to avoid hidden config bugs.
function read(name: string) {
  return process.env[name]?.trim();
}

// Common bool parser for env flags.
// Accepts friendly values so local setup is less fragile.
function readBool(name: string, fallback = false) {
  const value = read(name);
  if (!value) return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

// Lazy env loader:
// validate only when runtime is invoked, so build/dev tooling can still run
// even when model credentials are not configured yet.
export function getAgentEnv(): AgentEnv {
  const apiKey = read("OPENAI_API_KEY");
  if (!apiKey) {
    throw new Error("Missing OPENAI_API_KEY. Set it in .env.local");
  }

  return {
    OPENAI_API_KEY: apiKey,
    OPENAI_BASE_URL: read("OPENAI_BASE_URL"),
    OPENAI_CHAT_MODEL: read("OPENAI_CHAT_MODEL") ?? "gpt-4o-mini",
    OPENAI_EMBEDDING_MODEL: read("OPENAI_EMBEDDING_MODEL") ?? "text-embedding-3-small",
    OPENAI_SKIP_MODEL_CHECK: readBool("OPENAI_SKIP_MODEL_CHECK", false)
  };
}
