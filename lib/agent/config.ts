export const AGENT_CONFIG = {
  chatModel: "gpt-4o-mini",
  embeddingModel: "text-embedding-3-small",
  maxSteps: 8,
  memoryFile: ".agent-memory/vector-store.json",
  memoryTopK: 5
} as const;

