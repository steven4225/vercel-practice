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
      <p>Try: "帮我列出当前项目根目录下的文件"</p>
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
