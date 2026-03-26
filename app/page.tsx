"use client";

import { FormEvent, useState } from "react";
import { useChat } from "ai/react";

export default function HomePage() {
  const [text, setText] = useState("");
  const { messages, append, status } = useChat({
    api: "/api/chat"
  });

  const submitting = status === "submitted" || status === "streaming";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    await append({ role: "user", content: value });
    setText("");
  }

  return (
    <main>
      <h1>Vercel AI SDK Agent Practice</h1>
      <p>Try one of these:</p>
      <p>1) 帮我列出当前目录文件</p>
      <p>2) 把 README.md 索引到长期记忆</p>
      <p>3) 根据长期记忆总结这个项目目标</p>
      <div className="panel">
        <div className="messages">
          {messages.map((m) => (
            <div key={m.id} className={`bubble ${m.role === "user" ? "user" : "assistant"}`}>
              {m.content || "(tool call...)"}
            </div>
          ))}
        </div>
        <form onSubmit={onSubmit}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ask the agent..."
          />
          <button type="submit" disabled={submitting}>
            {submitting ? "Running..." : "Send"}
          </button>
        </form>
      </div>
    </main>
  );
}
