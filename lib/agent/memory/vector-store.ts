import { cosineSimilarity, embed } from "ai";
import { promises as fs } from "node:fs";
import path from "node:path";
import { AGENT_CONFIG } from "../config";
import { getEmbeddingModelId, getOpenAIProvider } from "../provider";
import { safePath } from "../security";

// 元数据：类似 Go struct tag 里附带的上下文信息。
type MemoryMeta = {
  source: string;
  tags: string[];
  createdAt: string;
};

// 单条向量记录（text + embedding + meta）。
type MemoryRecord = {
  id: string;
  text: string;
  embedding: number[];
  meta: MemoryMeta;
};

// 文件持久化结构。当前是最小实现，后续可迁移到 pgvector/lancedb。
type MemoryStore = {
  version: 1;
  records: MemoryRecord[];
};

type SearchResult = {
  id: string;
  text: string;
  score: number;
  meta: MemoryMeta;
};

function nowIso() {
  return new Date().toISOString();
}

function uid(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function chunkText(text: string, chunkSize = 1200, overlap = 200) {
  // 文本切片策略：保留 overlap，降低“切断语义”造成的召回损失。
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(text.length, start + chunkSize);
    const slice = text.slice(start, end).trim();
    if (slice) chunks.push(slice);
    if (end >= text.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks;
}

async function ensureStoreFile() {
  // 初始化存储目录与文件（幂等）。
  const storePath = safePath(AGENT_CONFIG.memoryFile);
  const dir = path.dirname(storePath);
  await fs.mkdir(dir, { recursive: true });
  try {
    await fs.access(storePath);
  } catch {
    const initial: MemoryStore = { version: 1, records: [] };
    await fs.writeFile(storePath, JSON.stringify(initial, null, 2), "utf8");
  }
  return storePath;
}

async function readStore(): Promise<MemoryStore> {
  const storePath = await ensureStoreFile();
  const raw = await fs.readFile(storePath, "utf8");
  const parsed = JSON.parse(raw) as MemoryStore;
  if (!parsed.records) {
    return { version: 1, records: [] };
  }
  return parsed;
}

async function writeStore(store: MemoryStore) {
  const storePath = await ensureStoreFile();
  await fs.writeFile(storePath, JSON.stringify(store, null, 2), "utf8");
}

async function embedText(value: string) {
  const openai = getOpenAIProvider();
  const embeddingModel = openai.embedding(getEmbeddingModelId());
  // embed 是一次远程模型调用，必须 await。
  const { embedding } = await embed({
    model: embeddingModel,
    value
  });
  return embedding;
}

export async function rememberText(input: {
  text: string;
  source?: string;
  tags?: string[];
}) {
  // TS 中 input.source?: string 对应 Go 里可选字段的语义；
  // 使用 ?? 设置默认值，比 || 更安全（不会误伤空字符串）。
  const text = input.text.trim();
  if (!text) {
    throw new Error("Cannot store empty memory.");
  }

  const embedding = await embedText(text);
  const store = await readStore();
  const record: MemoryRecord = {
    id: uid("mem"),
    text,
    embedding,
    meta: {
      source: input.source ?? "chat",
      tags: input.tags ?? [],
      createdAt: nowIso()
    }
  };
  store.records.push(record);
  await writeStore(store);
  return {
    id: record.id,
    source: record.meta.source,
    createdAt: record.meta.createdAt
  };
}

export async function searchMemory(query: string, topK: number = AGENT_CONFIG.memoryTopK) {
  const q = query.trim();
  if (!q) return [] as SearchResult[];

  const store = await readStore();
  if (store.records.length === 0) return [] as SearchResult[];

  const qEmbedding = await embedText(q);
  // 这里是典型 map -> sort -> slice 的函数式管道。
  const ranked = store.records
    .map((record) => ({
      id: record.id,
      text: record.text,
      meta: record.meta,
      score: cosineSimilarity(qEmbedding, record.embedding)
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, topK));

  return ranked;
}

export async function indexFileToMemory(filePath: string, maxChars = 12000) {
  const target = safePath(filePath);
  const raw = await fs.readFile(target, "utf8");
  const content = raw.slice(0, maxChars);
  const chunks = chunkText(content);
  if (chunks.length === 0) {
    return { filePath, chunks: 0, indexed: 0 };
  }

  let indexed = 0;
  // 顺序写入便于控制速率；后续可改并发批处理提升吞吐。
  for (let i = 0; i < chunks.length; i += 1) {
    await rememberText({
      text: chunks[i],
      source: `${filePath}#chunk-${i + 1}`,
      tags: ["file", "auto-indexed"]
    });
    indexed += 1;
  }

  return { filePath, chunks: chunks.length, indexed };
}
