import { tool } from "ai";
import { z } from "zod";
import { AGENT_CONFIG } from "../config";
import { indexFileToMemory, rememberText, searchMemory } from "../memory/vector-store";

// memory 工具是 Agent 的“长期记忆接口层”。
// 和文件工具不同：这里操作的是语义索引，不是原始文件系统。
export const rememberTextTool = tool({
  description:
    "Store durable knowledge into vector memory. Use this for facts, decisions, constraints, and project notes.",
  parameters: z.object({
    text: z.string().min(1),
    source: z.string().default("chat"),
    tags: z.array(z.string()).default([])
  }),
  execute: async ({ text, source, tags }) => {
    return rememberText({ text, source, tags });
  }
});

export const searchMemoryTool = tool({
  description:
    "Search long-term vector memory for relevant context. Use this before answering non-trivial project questions.",
  parameters: z.object({
    query: z.string().min(1),
    topK: z.number().int().positive().max(10).default(AGENT_CONFIG.memoryTopK)
  }),
  execute: async ({ query, topK }) => {
    return searchMemory(query, topK);
  }
});

export const indexFileTool = tool({
  description:
    "Chunk a local text file, embed it, and store chunks into vector memory for future retrieval (RAG).",
  parameters: z.object({
    filePath: z.string(),
    maxChars: z.number().int().positive().max(30000).default(12000)
  }),
  execute: async ({ filePath, maxChars }) => {
    return indexFileToMemory(filePath, maxChars);
  }
});
