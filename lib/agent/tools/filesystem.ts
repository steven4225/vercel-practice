import { tool } from "ai";
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { safePath } from "../security";

// 每个 tool 都由两部分组成：
// 1) parameters: zod schema（相当于 Go 的请求结构 + 校验）
// 2) execute: 真正执行逻辑（通常是 async I/O）
export const listFilesTool = tool({
  description: "List files/folders in a local directory under this project.",
  parameters: z.object({
    dir: z.string().default("."),
    limit: z.number().int().positive().max(200).default(100)
  }),
  execute: async ({ dir, limit }) => {
    const target = safePath(dir);
    const entries = await fs.readdir(target, { withFileTypes: true });
    return entries.slice(0, limit).map((entry) => ({
      name: entry.name,
      type: entry.isDirectory() ? "dir" : "file"
    }));
  }
});

export const readFileTool = tool({
  description: "Read a UTF-8 text file under this project.",
  parameters: z.object({
    filePath: z.string(),
    maxChars: z.number().int().positive().max(30000).default(6000)
  }),
  execute: async ({ filePath, maxChars }) => {
    const target = safePath(filePath);
    const content = await fs.readFile(target, "utf8");
    return content.slice(0, maxChars);
  }
});

export const writeFileTool = tool({
  description: "Write UTF-8 text content to a file under this project.",
  parameters: z.object({
    filePath: z.string(),
    content: z.string()
  }),
  execute: async ({ filePath, content }) => {
    const target = safePath(filePath);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content, "utf8");
    return { ok: true, filePath };
  }
});
