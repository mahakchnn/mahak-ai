import Anthropic from "@anthropic-ai/sdk";
import { after } from "next/server";
import { SYSTEM_PROMPT } from "@/lib/prompt";
import { checkRateLimit } from "@/lib/rate-limit";
import { classifyReply, logMessage, type LogEntry } from "@/lib/analytics";

export const runtime = "nodejs";

const MODEL = "claude-haiku-5-5";
const MAX_TURNS = 10; // one turn = one visitor message + one reply
const MAX_MESSAGE_CHARS = 2000;
// Generous limit: the model may spend part of its budget reasoning before it writes.
// Answers themselves stay short because the system prompt asks for 2 to 4 sentences.
const MAX_OUTPUT_TOKENS = 2000;
const FALLBACK_REPLY =
  "Mahak would be happy to go deeper in a conversation. You can reach her by email (mc2976@cornell.edu) or on LinkedIn (linkedin.com/in/mahakch).";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from the environment

type ChatMessage = { role: "user" | "assistant"; content: string };

// Optional anonymous IDs from the browser, used only for the question log.
function readMeta(body: unknown) {
  const meta = (body as { meta?: Record<string, unknown> })?.meta ?? {};
  const id = (v: unknown) => (typeof v === "string" && /^[a-z0-9-]{1,40}$/i.test(v) ? v : "");
  const source: LogEntry["source"] = meta.source === "chip" || meta.source === "typed" ? meta.source : "";
  return { visitorId: id(meta.visitorId), conversationId: id(meta.conversationId), source };
}

// The route is stateless: each request carries the visitor's own conversation,
// and nothing is stored on the server between requests.
function validate(body: unknown): ChatMessage[] | string {
  if (!body || typeof body !== "object" || !Array.isArray((body as { messages?: unknown }).messages)) {
    return "Invalid request.";
  }
  const messages = (body as { messages: unknown[] }).messages;
  if (messages.length === 0) return "Invalid request.";
  if (messages.length > MAX_TURNS * 2 - 1) return "turn-limit";

  const clean: ChatMessage[] = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i] as { role?: unknown; content?: unknown };
    const expectedRole = i % 2 === 0 ? "user" : "assistant";
    if (m?.role !== expectedRole || typeof m.content !== "string") return "Invalid request.";
    const content = m.content.trim();
    if (!content) return "Invalid request.";
    if (content.length > MAX_MESSAGE_CHARS) return "too-long";
    clean.push({ role: expectedRole, content });
  }
  return clean;
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  const result = validate(body);
  if (typeof result === "string") {
    const status = 400;
    return Response.json({ error: result }, { status });
  }

  // Logged after the reply has been sent, so logging never slows a visitor down.
  const meta = readMeta(body);
  const question = result[result.length - 1].content;
  const turn = Math.ceil(result.length / 2);
  let logEntry: LogEntry | null = null;
  after(async () => {
    if (logEntry) await logMessage(logEntry);
  });

  const limit = await checkRateLimit(req);
  if (!limit.ok) {
    const message =
      limit.reason === "visitor"
        ? "You've asked a lot of questions in the last hour. Please try again a little later, or reach Mahak directly by email (mc2976@cornell.edu) or on LinkedIn (linkedin.com/in/mahakch)."
        : "Mahak's AI is taking a short break today. You can reach Mahak directly by email (mc2976@cornell.edu) or on LinkedIn (linkedin.com/in/mahakch).";
    logEntry = { ...meta, turn, question, replyType: "rate-limited", answer: "", stopReason: limit.reason ?? "" };
    return new Response(message, {
      status: 429,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const stream = client.messages.stream({
    model: MODEL,
    max_tokens: MAX_OUTPUT_TOKENS,
    system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    messages: result,
  });

  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      let sentText = false;
      let answer = "";
      let stopReason = "";
      let failed = false;
      try {
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta" && event.delta.text) {
            sentText = true;
            answer += event.delta.text;
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }
        const final = await stream.finalMessage().catch(() => null);
        stopReason = final?.stop_reason ?? "";
        if (final?.stop_reason === "max_tokens") {
          console.warn("Reply hit the token limit", { usage: final.usage });
        }
        // Never leave a visitor with an empty reply.
        if (!sentText) {
          console.warn("Empty reply from model", { stop_reason: final?.stop_reason });
          controller.enqueue(encoder.encode(FALLBACK_REPLY));
          answer = FALLBACK_REPLY;
          stopReason = `empty (${stopReason})`;
        }
      } catch (err) {
        console.error("Chat stream error", err);
        failed = true;
        controller.enqueue(
          encoder.encode("\n\nSomething went wrong. You can reach Mahak at mc2976@cornell.edu or linkedin.com/in/mahakch.")
        );
      } finally {
        logEntry = {
          ...meta,
          turn,
          question,
          replyType: failed ? "error" : classifyReply(answer),
          answer,
          stopReason,
        };
        controller.close();
      }
    },
  });

  return new Response(readable, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
