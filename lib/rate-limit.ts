import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// Limits that protect the API bill.
const PER_VISITOR_PER_HOUR = 20; // messages one visitor can send in an hour
const SITE_WIDE_PER_DAY = 500; // messages across all visitors in a day

// Upstash credentials come from Vercel environment variables. The Upstash integration in the
// Vercel Marketplace sets either the UPSTASH_ names or the KV_ names, so both are accepted.
const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;

const redis = url && token ? new Redis({ url, token }) : null;

const perVisitor = redis
  ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(PER_VISITOR_PER_HOUR, "1 h"), prefix: "mahak-ai:visitor" })
  : null;

const siteWide = redis
  ? new Ratelimit({ redis, limiter: Ratelimit.fixedWindow(SITE_WIDE_PER_DAY, "1 d"), prefix: "mahak-ai:site" })
  : null;

if (!redis) {
  console.warn("Rate limiting is off: Upstash Redis environment variables are not set.");
}

// Hash the IP address so no raw IP is ever stored.
async function visitorKey(ip: string): Promise<string> {
  const data = new TextEncoder().encode(ip);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest).slice(0, 12))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export type LimitResult = { ok: true } | { ok: false; reason: "visitor" | "site" };

export async function checkRateLimit(req: Request): Promise<LimitResult> {
  if (!perVisitor || !siteWide) return { ok: true };

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";

  try {
    const visitor = await perVisitor.limit(await visitorKey(ip));
    if (!visitor.success) return { ok: false, reason: "visitor" };

    const site = await siteWide.limit("all");
    if (!site.success) return { ok: false, reason: "site" };
  } catch (err) {
    // If Redis is unreachable, keep the chat working rather than blocking every visitor.
    console.error("Rate limit check failed", err);
  }
  return { ok: true };
}
