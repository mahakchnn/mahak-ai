"use client";

import { useEffect, useRef, useState } from "react";
import { CONTACT, FALLBACK_NEXT, LABELS, NEXT, OPENING, OPENING_ASK, QUESTIONS, START, type QuestionKey } from "@/lib/site";

type ChatMessage = { role: "user" | "assistant"; content: string; key?: QuestionKey };

const MAX_TURNS = 10;
const MAX_CHARS = 2000;
const INACTIVITY_MS = 30 * 60 * 1000;
const GO_DEEPER = "Mahak would be happy to go deeper";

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

function keyFor(text: string): QuestionKey | undefined {
  const t = text.trim().toLowerCase();
  return (Object.keys(QUESTIONS) as QuestionKey[]).find((k) => QUESTIONS[k].toLowerCase() === t);
}

function ContactButtons({ onCopy, copied }: { onCopy: () => void; copied: boolean }) {
  return (
    <div className="contact-row">
      <a className="pill pill-solid" href={`mailto:${CONTACT.email}`}>Email Mahak</a>
      <a className="pill" href={CONTACT.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a>
      <button className="pill" onClick={onCopy}>{copied ? "Copied" : "Copy email"}</button>
    </div>
  );
}

export default function Home() {
  // History lives only in page memory: a refresh or a new tab starts a fresh conversation.
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [inlineContact, setInlineContact] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const lastActivity = useRef(Date.now());
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const conversationId = useRef(newId());

  const turnsUsed = messages.filter((m) => m.role === "user").length;
  const left = MAX_TURNS - turnsUsed;
  const limitReached = left <= 0;

  function newChat() {
    conversationId.current = newId();
    setMessages([]);
    setInput("");
    setContactOpen(false);
    setInlineContact(false);
    lastActivity.current = Date.now();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Clear the conversation after 30 minutes without activity.
  useEffect(() => {
    const timer = setInterval(() => {
      if (Date.now() - lastActivity.current > INACTIVITY_MS) newChat();
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  // Phones get a shorter placeholder so it fits on one line.
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 560px)");
    const update = () => setNarrow(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (messages.length) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(CONTACT.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.location.href = `mailto:${CONTACT.email}`;
    }
  }

  // Suggestions after the last answer: never a question already asked in this chat.
  function nextKeys(): QuestionKey[] {
    const asked = new Set(messages.filter((m) => m.role === "user").map((m) => m.key).filter(Boolean));
    const lastKey = [...messages].reverse().find((m) => m.role === "user")?.key;
    const pool = lastKey ? [...NEXT[lastKey], ...FALLBACK_NEXT] : FALLBACK_NEXT;
    return [...new Set(pool)].filter((k) => !asked.has(k)).slice(0, 2);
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

    const next: ChatMessage[] = [...history, { role: "user", content: question, key: keyFor(question) }];
    setMessages([...next, { role: "assistant", content: "" }]);
    setInput("");
    setInlineContact(false);
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Only role and content go to the server, exactly as before.
          messages: next.map(({ role, content }) => ({ role, content })),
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

  const answered = messages.filter((m) => m.role === "assistant" && m.content).length;
  const lastAnswer = [...messages].reverse().find((m) => m.role === "assistant")?.content ?? "";
  // A go-deeper reply already shows contact buttons, so skip "Talk to Mahak" right after one.
  const showTalk = answered >= 2 && !lastAnswer.startsWith(GO_DEEPER);
  const suggestions = messages.length === 0 ? START : loading ? [] : nextKeys();

  return (
    <div className="app">
      <header className="head">
        <div className="head-row">
          <div className="avatar" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/mahak.jpg" alt="" width={44} height={44} />
            <span className="ai-tag">AI</span>
          </div>
          <div className="head-text">
            <h1>Mahak’s AI</h1>
            <p><span className="wide-only">Answers about </span>Mahak Sharma<span className="wide-only">’s career</span></p>
          </div>
          <div className="head-actions">
            {messages.length > 0 && (
              <button className="pill" onClick={newChat}>New chat</button>
            )}
            <button
              className="pill"
              aria-expanded={contactOpen}
              aria-controls="contact-panel"
              onClick={() => setContactOpen((o) => !o)}
            >
              {contactOpen ? "Close" : "Contact"}
            </button>
          </div>
        </div>
        {contactOpen && (
          <div id="contact-panel" className="contact-panel">
            <ContactButtons onCopy={copyEmail} copied={copied} />
          </div>
        )}
      </header>

      <main className={`thread${messages.length === 0 ? " empty" : ""}`} aria-live="polite">
        <div className="msg assistant opening">
          <span className="sr-only">Mahak&apos;s AI said:</span>
          <div className="text">
            <p className="lead">{OPENING}</p>
            <p className="lead-ask">{OPENING_ASK}</p>
          </div>
        </div>

        {messages.map((m, i) => {
          const isLast = i === messages.length - 1;
          const qNum = messages.slice(0, i + 1).filter((x) => x.role === "user").length;
          const goDeeper = m.role === "assistant" && m.content.startsWith(GO_DEEPER);
          return (
            <div key={i} className={`msg ${m.role}`}>
              <span className="sr-only">{m.role === "user" ? "You said:" : "Mahak's AI said:"}</span>
              {m.role === "user" && <span className="qn" aria-hidden="true">{String(qNum).padStart(2, "0")}</span>}
              <div className="text">
                {!m.content ? (
                  <span className="typing">Thinking...</span>
                ) : m.role === "assistant" ? (
                  <Formatted text={m.content} />
                ) : (
                  m.content
                )}
              </div>
              {goDeeper && !(isLast && loading) && <ContactButtons onCopy={copyEmail} copied={copied} />}
            </div>
          );
        })}

        {!limitReached && (suggestions.length > 0 || showTalk) && !loading && (
          <div className="suggest">
            <p className="suggest-label">{messages.length === 0 ? "Start with" : "Ask next"}</p>
            <div className="chips">
              {suggestions.map((k) => (
                <button key={k} className="chip" onClick={() => send(QUESTIONS[k], "chip")}>
                  <span>{LABELS[k] ?? QUESTIONS[k]}</span>
                  <svg className="arrow" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ))}
              {showTalk && (
                <button
                  className="chip chip-solid"
                  aria-expanded={inlineContact}
                  onClick={() => {
                    setInlineContact((o) => !o);
                    setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 50);
                  }}
                >
                  Talk to Mahak
                </button>
              )}
            </div>
            {inlineContact && showTalk && <ContactButtons onCopy={copyEmail} copied={copied} />}
          </div>
        )}
        <div ref={endRef} />
      </main>

      <footer className="composer">
        {limitReached ? (
          <div className="limit">
            <p>This chat has reached its 10 questions.</p>
            <button className="pill pill-solid" onClick={newChat}>Start a new chat</button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            {left <= 2 && turnsUsed > 0 && (
              <p className="left">{left === 1 ? "1 question left in this chat" : `${left} questions left in this chat`}</p>
            )}
            <div className="field">
              <label htmlFor="question" className="sr-only">Your question</label>
              <textarea
                id="question"
                ref={inputRef}
                value={input}
                maxLength={MAX_CHARS}
                placeholder={narrow ? "Ask your own question" : "Ask anything, like: Has she used the Claude API?"}
                rows={1}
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
          </form>
        )}
        <p className="fine">
          Answers approved by Mahak. Questions logged anonymously.{" "}
          <a href={CONTACT.github} target="_blank" rel="noopener noreferrer">How it’s built</a>
        </p>
      </footer>
    </div>
  );
}
