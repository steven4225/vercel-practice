export const AGENT_CONFIG = {
  // Maximum model-tool rounds in one request.
  maxSteps: 8,
  // Local durable memory store path.
  memoryFile: ".agent-memory/vector-store.json",
  // Default number of retrieved memory chunks.
  memoryTopK: 5,
  // Maximum allowed incident query window to keep diagnosis responsive.
  opsMaxWindowHours: 168,
  // Cache snapshot file reads in-memory for short bursts of tool calls.
  opsSnapshotCacheTtlMs: 5000,
  // Cache query results to reduce repeated same-window scans.
  opsQueryCacheTtlMs: 15000
} as const;

