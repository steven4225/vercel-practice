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
- Ops strategy tools (read-only diagnosis + report):
  - `validate_observability_data`: run integrity checks on snapshot data before diagnosis
  - `query_metrics`: query metric points by service and time window
  - `search_logs`: search logs by service/level/keyword and time window
  - `list_changes`: list deploy/config/experiment timeline events
  - `generate_incident_report`: persist structured diagnosis report
  - `list_incident_reports`: list latest incident reports for replay/review
  - `label_incident_report`: save human ground-truth root cause label
  - `list_incident_labels`: list latest human labels
  - `evaluate_incident_reports`: compute Top1/Top3 and high-confidence false-positive rate
  - `list_agent_runs`: inspect recent audited tool runs with duration
  - `summarize_agent_runs`: get avg/p50/p95 and error-rate by tool
  - `export_evaluation_report`: export a markdown report with replay + runtime metrics
- Guardrails:
  - incident query window is capped (`opsMaxWindowHours`, default 168h)
  - repeated same-window queries are cached briefly in-process
- Persistent local vector store at `.agent-memory/vector-store.json`
- Local observability snapshot at `.agent-observability/snapshot.json`
- Incident report store at `.agent-observability/incident-reports.json`
- Incident label store at `.agent-observability/incident-labels.json`
- Agent run audit log at `.agent-observability/agent-runs.json`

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
OPENAI_BASE_URL=
OPENAI_CHAT_MODEL=gpt-4o-mini
OPENAI_EMBEDDING_MODEL=text-embedding-3-small
OPENAI_SKIP_MODEL_CHECK=
```

`OPENAI_BASE_URL` is optional. Set it when using a proxy/gateway or OpenAI-compatible provider.
`OPENAI_SKIP_MODEL_CHECK=true` can bypass model preflight temporarily when your provider does not expose `/models`.

3. Run dev server

```bash
npm run dev
```

Open `http://localhost:3000`.
Open `http://localhost:3000/dashboard` for the visualization dashboard.

## Suggested Practice Commands

- `帮我列出当前目录文件`
- `把 README.md 索引到长期记忆`
- `根据长期记忆总结这个项目的关键设计`
- `记住：我们的编码规范是优先小步迭代`
- `搜索长期记忆里关于编码规范的信息`
- `诊断 feed_api_p99_ms 在 2026-04-02T05:00:00Z 到 2026-04-02T07:00:00Z 的升高原因，并生成 incident report`
- `列出最近 10 条 incident reports`
- `给 reportId=xxx 标注真实根因为 timeline cache timeout`
- `评估最近 200 条报告的 Top1/Top3 命中率`
