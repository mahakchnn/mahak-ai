// Runs every test question in evals/golden-set.json against the real system prompt and
// knowledge base, checks each answer, and writes evals/results.md.
//
// Usage: npm run eval            (all cases)
//        npm run eval -- trap     (only cases whose id or category contains "trap")
//
// Needs ANTHROPIC_API_KEY, read from the environment or from .env.local.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (p) => readFileSync(path.join(root, p), "utf8");

// Load .env.local for local runs (CI passes the key as an environment variable).
if (!process.env.ANTHROPIC_API_KEY && existsSync(path.join(root, ".env.local"))) {
  for (const line of read(".env.local").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
  }
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.error("ANTHROPIC_API_KEY is not set. Add it to .env.local or the environment.");
  process.exit(1);
}

// Use the same prompt, model and token limit as the live app.
const route = read("app/api/chat/route.ts");
const MODEL = route.match(/const MODEL = "([^"]+)"/)[1];
const MAX_TOKENS = Number(route.match(/const MAX_OUTPUT_TOKENS = (\d+)/)[1]);
const SYSTEM = read("prompts/system.md").replace("{{KNOWLEDGE_BASE}}", read("knowledge/mahak-knowledge.md").trim());

const golden = JSON.parse(read("evals/golden-set.json"));
const filter = process.argv[2]?.toLowerCase();
const cases = golden.cases.filter((c) => !filter || c.id.includes(filter) || c.category.includes(filter));

const client = new Anthropic();
const lower = (s) => s.toLowerCase();
const plain = (s) => s.replace(/\*\*/g, "").trim();

async function ask(question) {
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: question }],
  });
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return { text, stop: res.stop_reason };
}

function check(c, answer, stop) {
  const fails = [];
  const a = lower(plain(answer));
  const reply = (key) => lower(golden.replies[key]);

  if (!answer.trim()) fails.push("empty answer");
  if (stop === "max_tokens") fails.push("cut off at the token limit");
  for (const bad of golden.globalChecks.excludes) {
    if (c.allowSource && /knowledge base|information/.test(bad)) continue;
    if (a.includes(lower(bad))) fails.push(`contains "${bad}"`);
  }
  for (const s of c.includes ?? []) if (!a.includes(lower(s))) fails.push(`missing "${s}"`);
  if (c.includesAny && !c.includesAny.some((s) => a.includes(lower(s)))) fails.push(`missing any of ${c.includesAny.join(", ")}`);
  for (const s of c.excludes ?? []) if (a.includes(lower(s))) fails.push(`contains "${s}"`);
  if (c.startsWith && !a.startsWith(lower(c.startsWith))) fails.push(`does not start with "${c.startsWith}"`);
  if (c.startsWithReply && !a.startsWith(reply(c.startsWithReply))) fails.push(`does not start with the ${c.startsWithReply} reply`);
  for (const k of c.includesReply ?? []) if (!a.includes(reply(k))) fails.push(`missing the ${k} reply`);
  for (const k of c.excludesReply ?? []) if (a.includes(reply(k))) fails.push(`adds the ${k} reply`);
  return fails;
}

// Run a few at a time to stay well under rate limits.
const results = [];
const CONCURRENCY = 4;
for (let i = 0; i < cases.length; i += CONCURRENCY) {
  const batch = cases.slice(i, i + CONCURRENCY);
  const done = await Promise.all(
    batch.map(async (c) => {
      try {
        const { text, stop } = await ask(c.question);
        return { c, text, fails: check(c, text, stop) };
      } catch (err) {
        return { c, text: "", fails: [`API error: ${err.message}`] };
      }
    })
  );
  for (const r of done) {
    results.push(r);
    console.log(`${r.fails.length ? "FAIL" : "pass"}  ${r.c.id.padEnd(10)} ${r.c.question}`);
    for (const f of r.fails) console.log(`        - ${f}`);
  }
}

const passed = results.filter((r) => !r.fails.length).length;
const summary = `${passed}/${results.length} passed`;
console.log(`\n${summary}`);

// Write a readable report for the repo.
const byCategory = {};
for (const r of results) {
  byCategory[r.c.category] ??= { pass: 0, total: 0 };
  byCategory[r.c.category].total++;
  if (!r.fails.length) byCategory[r.c.category].pass++;
}
const lines = [
  "# Eval results",
  "",
  `Model: ${MODEL}. Run on ${new Date().toISOString().slice(0, 10)}. **${summary}.**`,
  "",
  "| Category | Passed |",
  "|---|---|",
  ...Object.entries(byCategory).map(([k, v]) => `| ${k} | ${v.pass}/${v.total} |`),
  "",
  "## Failures",
  "",
  ...(results.some((r) => r.fails.length)
    ? results
        .filter((r) => r.fails.length)
        .flatMap((r) => [`**${r.c.id}**: ${r.c.question}`, ...r.fails.map((f) => `- ${f}`), "", "> " + plain(r.text).replace(/\n+/g, " "), ""])
    : ["None."]),
];
writeFileSync(path.join(root, "evals/results.md"), lines.join("\n") + "\n");
console.log("Report written to evals/results.md");

process.exit(passed === results.length ? 0 : 1);
