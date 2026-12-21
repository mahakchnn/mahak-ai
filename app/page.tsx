"use client";

import { useEffect, useRef, useState } from "react";
import { CONTACT, QUICK_ANSWERS, SUGGESTED } from "@/lib/site";

type ChatMessage = { role: "user" | "assistant"; content: string };

const MAX_TURNS = 10;
const MAX_CHARS = 2000;
const INACTIVITY_MS = 30 * 60 * 1000;

// Turn plain emails and linkedin/http links into clickable links.
function Linkified({ text }: { text: string }) {
  const pattern = /([\w.+-]+@[\w-]+\.[\w.]*\w|https?:\/\/[^\s)]+|linkedin\.com\/[^\s)]+)/g;
  return (
    <>
      {text.split(pattern).map((part, i) => {
        if (!part) return null;
        if (/^[\w.+-]+@[\w-]+\.[\w.]*\w$/.test(part)) {
          return <a key={i} href={`mailto:${part}`}>{part}</a>;
        }
        if (/^(https?:\/\/|linkedin\.com\/)/.test(part)) {
          // Keep trailing punctuation, such as a sentence-ending period, out of the link.
          const trail = part.match(/[.,;:!?]+$/)?.[0] ?? "";
          const url = trail ? part.slice(0, -trail.length) : part;
          const href = url.startsWith("http") ? url : `https://${url}`;
          return (
            <span key={i}>
              <a href={href} target="_blank" rel="noopener noreferrer">{url}</a>
              {trail}
            </span>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

// Inline formatting: **bold** plus links.
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^\*\*[^*]+\*\*$/.test(part) ? (
          <strong key={i}><Linkified text={part.slice(2, -2)} /></strong>
        ) : (
          <Linkified key={i} text={part} />
        )
      )}
    </>
  );
}

// Render a reply as short paragraphs and bullet lists. Only bold, paragraphs and "- " bullets are supported.
function Formatted({ text: raw }: { text: string }) {
  // Safety net: if the model writes a markdown link like [label](url), keep just the url.
  const text = raw.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_m, _label, url) => url);
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return (
    <>
      {blocks.map((block, i) => {
        const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
        if (lines.length > 0 && lines.every((l) => /^[-*\u2022]\s+/.test(l))) {
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}><Inline text={l.replace(/^[-*\u2022]\s+/, "")} /></li>
              ))}
            </ul>
          );
        }
        return <p key={i}><Inline text={lines.join(" ")} /></p>;
      })}
    </>
  );
}

// Random anonymous IDs for the question log. They identify a browser and a chat, never a person.
function newId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function getVisitorId() {
  try {
    let id = localStorage.getItem("mahak-ai-visitor");
    if (!id) {
      id = newId();
      localStorage.setItem("mahak-ai-visitor", id);
    }
    return id;
  } catch {
    return "";
  }
}

export default function Home() {
  // History lives only in page memory: a refresh or a new tab starts a fresh conversation.
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const lastActivity = useRef(Date.now());
  const logRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const conversationId = useRef(newId());

  const turnsUsed = messages.filter((m) => m.role === "user").length;
  const limitReached = turnsUsed >= MAX_TURNS;

  function newChat() {
    conversationId.current = newId();
    setMessages([]);
    setInput("");
    lastActivity.current = Date.now();
  }

  // Clear the conversation after 30 minutes without activity.
  useEffect(() => {
    const timer = setInterval(() => {
      if (Date.now() - lastActivity.current > INACTIVITY_MS) newChat();
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // Scroll the chat log to the n-th question and highlight it briefly.
  function jumpTo(n: number) {
    const log = logRef.current;
    const target = log?.querySelector<HTMLElement>(`[data-q="${n}"]`);
    if (!log || !target) return;
    log.scrollTo({ top: target.offsetTop - 12, behavior: "smooth" });
    target.classList.remove("flash");
    void target.offsetWidth;
    target.classList.add("flash");
  }

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(CONTACT.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.location.href = `mailto:${CONTACT.email}`;
    }
  }

  async function send(text: string, source: "chip" | "typed" = "typed") {
    const question = text.trim();
    if (!question || loading || limitReached) return;

    let history = messages;
    if (Date.now() - lastActivity.current > INACTIVITY_MS) {
      history = [];
      conversationId.current = newId();
    }
    lastActivity.current = Date.now();

    // Bring the whole chat panel into view when a conversation starts.
    if (history.length === 0) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

    const next: ChatMessage[] = [...history, { role: "user", content: question }];
    setMessages([...next, { role: "assistant", content: "" }]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next,
          meta: { visitorId: getVisitorId(), conversationId: conversationId.current, source },
        }),
      });
      // Rate limited: show the server's friendly message instead of an error.
      if (res.status === 429) {
        const text = await res.text();
        setMessages([...next, { role: "assistant", content: text }]);
        return;
      }
      if (!res.ok || !res.body) throw new Error("Request failed");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let reply = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        reply += decoder.decode(value, { stream: true });
        setMessages([...next, { role: "assistant", content: reply }]);
      }
      if (!reply.trim()) {
        setMessages([
          ...next,
          {
            role: "assistant",
            content: `Mahak would be happy to go deeper in a conversation. You can reach her by email (${CONTACT.email}) or on LinkedIn (linkedin.com/in/mahakch).`,
          },
        ]);
      }
    } catch {
      setMessages([
        ...next,
        {
          role: "assistant",
          content: `Something went wrong. You can reach Mahak at ${CONTACT.email} or linkedin.com/in/mahakch.`,
        },
      ]);
    } finally {
      setLoading(false);
      lastActivity.current = Date.now();
    }
  }

  return (
    <>
      <header className="topbar">
        <span className="brand">Mahak Sharma</span>
        <nav aria-label="Links">
          <a href={CONTACT.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a>
          <a href={CONTACT.github} target="_blank" rel="noopener noreferrer">GitHub</a>
          <a href={`mailto:${CONTACT.email}`}>Contact</a>
        </nav>
      </header>

      <main className="wrap">
        <section className="hero">
          <p className="eyebrow">Mahak&apos;s AI</p>
          <h1>Ask Mahak&apos;s AI about her career.</h1>
          <p className="hero-sub">Explore her experience, projects and education, and the roles she is looking for.</p>
        </section>

        <section className="panel" ref={panelRef} aria-label="Mahak's AI assistant">
          <div className="panel-bar">
            <span>Chat</span>
            <button className="bar-btn" onClick={newChat}>New chat</button>
          </div>

          <div className="panel-body">
            <div className="panel-intro">
              <p className="eyebrow">Mahak&apos;s AI</p>
              <h2>What are you curious about?</h2>
              <p>Explore her work in AI strategy and operations, the teams she has led, or the kind of role she is looking for.</p>
              {turnsUsed > 0 && (
                <div className="history">
                  <p className="label">Questions in this chat <span className="count">{turnsUsed}</span></p>
                  <ol>
                    {messages
                      .filter((m) => m.role === "user")
                      .map((m, i) => (
                        <li key={i}>
                          <button className="history-item" onClick={() => jumpTo(i)}>
                            <span className="num">{String(i + 1).padStart(2, "0")}</span>
                            <span>{m.content}</span>
                          </button>
                        </li>
                      ))}
                  </ol>
                </div>
              )}
            </div>

            <div className="panel-chat">
              <div className="log" ref={logRef} aria-live="polite">
                {messages.length === 0 ? (
                  <div className="starters">
                    <p className="label">Good starting points</p>
                    {SUGGESTED.map((q) => (
                      <button key={q} className="starter" onClick={() => send(q, "chip")}>
                        {q}
                      </button>
                    ))}
                  </div>
                ) : (
                  messages.map((m, i) => (
                    <div
                      key={i}
                      className={`msg ${m.role}`}
                      data-q={m.role === "user" ? messages.slice(0, i).filter((x) => x.role === "user").length : undefined}
                    >
                      <span className="who">{m.role === "user" ? "You" : "Mahak's AI"}</span>
                      <div className="text">
                        {!m.content ? (
                          <span className="typing">Thinking...</span>
                        ) : m.role === "assistant" ? (
                          <Formatted text={m.content} />
                        ) : (
                          m.content
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {limitReached ? (
                <div className="limit">
                  <p>This conversation has reached its limit.</p>
                  <button className="ask" onClick={newChat}>Start a new chat</button>
                </div>
              ) : (
                <form
                  className="composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    send(input);
                  }}
                >
                  <label htmlFor="question">Question</label>
                  <div className="field">
                    <textarea
                      id="question"
                      value={input}
                      maxLength={MAX_CHARS}
                      placeholder="Ask about Mahak's experience, projects or education"
                      rows={2}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          send(input);
                        }
                      }}
                    />
                    <button className="ask" type="submit" disabled={loading || !input.trim()}>
                      Ask
                    </button>
                  </div>
                  <p className="hint">
                    Press Enter to send. Shift+Enter adds a new line. Please keep confidential information out of the chat. Questions are logged anonymously to improve this assistant.
                  </p>
                </form>
              )}
            </div>
          </div>
        </section>

        <details className="quick">
          <summary>
            <span>Not sure what to ask?</span>
            <strong>Browse quick answers</strong>
          </summary>
          <div className="quick-list">
            {QUICK_ANSWERS.map((qa) => (
              <details key={qa.q} className="qa">
                <summary>{qa.q}</summary>
                <p>{qa.intro}</p>
                <ul>
                  {qa.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </details>
      </main>

      <footer className="cta">
        <div className="wrap">
          <p className="eyebrow">Start a conversation</p>
          <h2>Looking for an AI strategist who builds?</h2>
          <div className="cta-actions">
            <a className="btn solid" href={CONTACT.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>
            <button className="btn" onClick={copyEmail}>{copied ? "Email copied" : "Copy email"}</button>
            <a className="btn" href={CONTACT.github} target="_blank" rel="noopener noreferrer">View on GitHub</a>
          </div>
          <div className="foot">
            <span>Mahak Sharma | San Francisco Bay Area</span>
            <span>Answers come only from a knowledge base Mahak wrote and approved.</span>
          </div>
        </div>
      </footer>
    </>
  );
}
