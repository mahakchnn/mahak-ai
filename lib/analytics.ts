// Anonymous question log. Each message is sent to a Google Apps Script webhook that adds a row
// to the "Mahak AI question log" sheet. No IP addresses or personal details are logged:
// the visitor ID is a random string the browser makes up, not tied to who the visitor is.
//
// Needs ANALYTICS_WEBHOOK_URL and ANALYTICS_WEBHOOK_SECRET. Without them, logging is off.
// Logging must never slow down or break a reply, so every error here is swallowed.

const URL_ENV = process.env.ANALYTICS_WEBHOOK_URL;
const SECRET_ENV = process.env.ANALYTICS_WEBHOOK_SECRET;
const TIMEOUT_MS = 5000;

export type ReplyType = "answered" | "go deeper" | "off-topic" | "trust" | "rate-limited" | "error";

export type LogEntry = {
  visitorId: string;
  conversationId: string;
  turn: number;
  source: "chip" | "typed" | "";
  question: string;
  replyType: ReplyType;
  answer: string;
  stopReason: string;
};

// Work out which kind of reply the bot gave from its fixed wording.
export function classifyReply(answer: string): ReplyType {
  const a = answer.trim();
  if (a.startsWith("I can only answer questions about Mahak")) return "off-topic";
  if (a.startsWith("Every answer here comes from information Mahak wrote")) return "trust";
  if (a.startsWith("Mahak would be happy to go deeper")) return "go deeper";
  return "answered";
}

export async function logMessage(entry: LogEntry): Promise<void> {
  if (!URL_ENV || !SECRET_ENV) return;
  try {
    await fetch(URL_ENV, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // Apps Script reads the raw body
      body: JSON.stringify({ secret: SECRET_ENV, ...entry }),
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.warn("Question log failed", err instanceof Error ? err.message : err);
  }
}
