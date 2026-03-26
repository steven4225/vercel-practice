import { openai } from "@ai-sdk/openai";
import { streamText, tool } from "ai";
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";

export const maxDuration = 30;

function safePath(inputPath: string) {
  const root = process.cwd();
  const resolved = path.resolve(root, inputPath);
  if (!resolved.startsWith(root)) {
    throw new Error(`Path escapes workspace: ${inputPath}`);
  }
  return resolved;
}

export async function POST(req: Request) {
  const { messages } = await req.json();

  const result = streamText({
    model: openai("gpt-4o-mini"),
    system:
      "You are a helpful coding practice agent. Use tools when needed. Reply in Chinese if the user writes Chinese.",
    messages,
    maxSteps: 5,
    tools: {
      listFiles: tool({
        description: "List files/folders in a local directory under this project.",
        parameters: z.object({
          dir: z.string().default(".")
        }),
        execute: async ({ dir }) => {
          const target = safePath(dir);
          const entries = await fs.readdir(target, { withFileTypes: true });
          return entries.map((entry) => ({
            name: entry.name,
            type: entry.isDirectory() ? "dir" : "file"
          }));
        }
      }),
      readFile: tool({
        description: "Read a UTF-8 text file under this project.",
        parameters: z.object({
          filePath: z.string(),
          maxChars: z.number().int().positive().max(20000).default(4000)
        }),
        execute: async ({ filePath, maxChars }) => {
          const target = safePath(filePath);
          const content = await fs.readFile(target, "utf8");
          return content.slice(0, maxChars);
        }
      })
    }
  });

  return result.toDataStreamResponse();
}
