# Vercel AI SDK Agent Practice (Harness Style)

This project is a non-MVP practice agent inspired by `learn-claude-code` ideas:

- tool-driven execution
- modular harness architecture
- safe workspace boundaries
- durable vector memory (RAG)

## Features

- Chat agent with multi-step tool loop (`maxSteps=8`)
- File tools: list/read/write
- Memory tools:
  - `remember_text`: store durable facts into vector memory
  - `search_memory`: retrieve relevant memories by semantic similarity
  - `index_file_to_memory`: chunk + embed file content for RAG
- Persistent local vector store at `.agent-memory/vector-store.json`

## Project Structure

- `app/api/chat/route.ts`: HTTP entrypoint
- `lib/agent/runtime.ts`: model + loop + tool registry wiring
- `lib/agent/prompt.ts`: system prompt
- `lib/agent/security.ts`: workspace path guard
- `lib/agent/tools/*`: tool modules
- `lib/agent/memory/vector-store.ts`: file-backed vector memory

## Setup

1. Install dependencies

```bash
npm install
```

2. Create `.env.local`

```bash
OPENAI_API_KEY=your_openai_api_key_here
```

3. Run dev server

```bash
npm run dev
```

Open `http://localhost:3000`.

## Suggested Practice Commands

- `帮我列出当前目录文件`
- `把 README.md 索引到长期记忆`
- `根据长期记忆总结这个项目的关键设计`
- `记住：我们的编码规范是优先小步迭代`
- `搜索长期记忆里关于编码规范的信息`
