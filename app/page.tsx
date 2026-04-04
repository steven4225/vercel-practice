"use client";

import { FormEvent, useMemo, useState } from "react";
import { useChat } from "ai/react";
import Link from "next/link";

type QuickAction = {
  title: string;
  prompt: string;
  tag: "diagnosis" | "evaluation" | "ops";
};

const QUICK_ACTIONS: QuickAction[] = [
  {
    title: "数据质量自检",
    tag: "ops",
    prompt:
      "先执行 validate_observability_data，然后用简短结论说明当前数据质量是否足够支撑诊断。"
  },
  {
    title: "故障诊断并落报告",
    tag: "diagnosis",
    prompt:
      "诊断 feed_api_p99_ms 在 2026-04-02T05:00:00Z 到 2026-04-02T07:00:00Z 的升高原因，给出证据链并生成 incident report。"
  },
  {
    title: "查看工具延迟画像",
    tag: "ops",
    prompt: "汇总最近 200 条 agent runs 的 avg/p50/p95 与错误率，并给出优化优先级。"
  },
  {
    title: "导出评估报告",
    tag: "evaluation",
    prompt:
      "导出最近 200 条回放评估报告到 docs/ops-evaluation-latest.md，并总结 Top1/Top3 和误报风险。"
  }
];

export default function HomePage() {
  const [text, setText] = useState("");
  const { messages, append, status } = useChat({
    api: "/api/chat"
  });

  const submitting = status === "submitted" || status === "streaming";
  const summary = useMemo(() => {
    const assistantCount = messages.filter((m) => m.role === "assistant").length;
    const userCount = messages.filter((m) => m.role === "user").length;
    return { assistantCount, userCount, total: messages.length };
  }, [messages]);

  async function sendPrompt(prompt: string) {
    const value = prompt.trim();
    if (!value || submitting) return;
    await append({ role: "user", content: value });
    setText("");
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    await sendPrompt(text);
  }

  return (
    <main className="ops-shell">
      <section className="hero">
        <div>
          <p className="kicker">Ops Strategy Agent</p>
          <h1>Feed Reliability Console</h1>
          <p className="hero-text">
            集中完成诊断、标注、评估导出和运行时性能分析。先点左侧快捷动作，再在右侧追踪
            Agent 输出。
          </p>
        </div>
        <div className="hero-stats">
          <div>
            <span>Messages</span>
            <strong>{summary.total}</strong>
          </div>
          <div>
            <span>User</span>
            <strong>{summary.userCount}</strong>
          </div>
          <div>
            <span>Assistant</span>
            <strong>{summary.assistantCount}</strong>
          </div>
          <Link className="dashboard-link" href="/dashboard">
            Open Dashboard
          </Link>
        </div>
      </section>

      <section className="workspace">
        <aside className="left-panel">
          <h2>Quick Actions</h2>
          <p className="muted">点击后会把对应指令直接发送给 Agent。</p>
          <div className="action-list">
            {QUICK_ACTIONS.map((action) => (
              <button
                key={action.title}
                className={`action-card ${action.tag}`}
                onClick={() => sendPrompt(action.prompt)}
                disabled={submitting}
                type="button"
              >
                <span>{action.title}</span>
                <small>{action.prompt}</small>
              </button>
            ))}
          </div>

          <div className="runbook">
            <h3>Suggested Flow</h3>
            <ol>
              <li>先跑数据质量自检</li>
              <li>执行故障诊断并生成报告</li>
              <li>做人工标注与回放评估</li>
              <li>导出周报产物</li>
            </ol>
          </div>
        </aside>

        <section className="chat-panel">
          <div className="chat-head">
            <h2>Live Conversation</h2>
            <p>{submitting ? "Agent is running..." : "Ready"}</p>
          </div>

          <div className="messages">
            {messages.length === 0 ? (
              <div className="empty-state">还没有消息，先点击左侧一个快捷动作试试。</div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={`bubble ${m.role === "user" ? "user" : "assistant"}`}>
                  {m.content || "(tool call...)"}
                </div>
              ))
            )}
          </div>

          <form onSubmit={onSubmit} className="composer">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="输入你的指令，例如：列出最近10条incident reports"
            />
            <button type="submit" disabled={submitting}>
              {submitting ? "Running..." : "Send"}
            </button>
          </form>
        </section>
      </section>
    </main>
  );
}
