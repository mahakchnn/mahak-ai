// LLM-as-judge for Mahak AI.
//
// Step 1. Gets the chatbot's answer to every question in evals/golden-set.json (same prompt,
//         model and token limit as the live app) and saves them to evals/responses.json.
// Step 2. Sends each question and answer to a judge model with evals/judge-prompt.md, which
//         writes a critique and a GOOD or BAD outcome.
// Output: evals/alignment.csv with one row per question, ready to import into the
//         "Judge alignment" Google Sheet, where you add your own critique and outcome.
//
// Usage: npm run judge             (new chatbot answers, then judge them)
//        npm run judge -- --reuse  (keep the saved answers, only rerun the judge; use this
//                                   after changing judge-prompt.md, so both rounds grade
//                                   exactly the same answers)
//        npm run judge -- --holdout (use evals/holdout-set.json instead: questions the judge
//                                   prompt was never tuned on, to check it still agrees with you;
//                                   writes holdout-responses.json and holdout-alignment.csv)
//
// Needs ANTHROPIC_API_KEY, read from the environment or from .env.local.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";

const JUDGE_MODEL = "claude-sonnet-5-5"; // stronger than the chatbot's model, so it catches what the chatbot misses

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (p) => readFileSync(path.join(root, p), "utf8");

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

const KB = read("knowledge/mahak-knowledge.md").trim();
const route = read("app/api/chat/route.ts");
const BOT_MODEL = route.match(/const MODEL = "([^"]+)"/)[1];
const BOT_MAX_TOKENS = Number(route.match(/const MAX_OUTPUT_TOKENS = (\d+)/)[1]);
const BOT_SYSTEM = read("prompts/system.md").replace("{{KNOWLEDGE_BASE}}", KB);
const JUDGE_SYSTEM = read("evals/judge-prompt.md").replace(/<!--[\s\S]*?-->\s*/g, "").replace("{{KNOWLEDGE_BASE}}", KB);

const holdout = process.argv.includes("--holdout");
const prefix = holdout ? "holdout-" : "";
const golden = JSON.parse(read(holdout ? "evals/holdout-set.json" : "evals/golden-set.json"));
const reuse = process.argv.includes("--reuse");
const client = new Anthropic();
const textOf = (res) => res.content.filter((b) => b.type === "text").map((b) => b.text).join("");

async function inBatches(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

// Step 1: chatbot answers.
let responses;
const responsesPath = path.join(root, `evals/${prefix}responses.json`);
const saved = existsSync(responsesPath) ? JSON.parse(readFileSync(responsesPath, "utf8")) : null;
const savedOk = saved && !saved.some((r) => r.answer.startsWith("[API error"));
if (reuse && savedOk) {
  responses = saved;
  console.log(`Reusing ${responses.length} saved answers from evals/${prefix}responses.json`);
} else {
  if (reuse) console.log("No complete saved answers to reuse, so getting new ones.");
  console.log(`Getting answers from ${BOT_MODEL}...`);
  responses = await inBatches(golden.cases, 4, async (c) => {
    try {
      const res = await client.messages.create({
        model: BOT_MODEL,
        max_tokens: BOT_MAX_TOKENS,
        system: [{ type: "text", text: BOT_SYSTEM, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: c.question }],
      });
      return { id: c.id, category: c.category, question: c.question, answer: textOf(res) };
    } catch (err) {
      return { id: c.id, category: c.category, question: c.question, answer: `[API error: ${err.message}]` };
    }
  });
  writeFileSync(responsesPath, JSON.stringify(responses, null, 2) + "\n");
}

// Step 2: judge each answer.
console.log(`Judging with ${JUDGE_MODEL}...`);
const graded = await inBatches(responses, 4, async (r) => {
  try {
    const res = await client.messages.create({
      model: JUDGE_MODEL,
      max_tokens: 1000,
      system: [{ type: "text", text: JUDGE_SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: `<question>\n${r.question}\n</question>\n\n<answer>\n${r.answer}\n</answer>` }],
    });
    const raw = textOf(res);
    const json = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
    const outcome = String(json.outcome).toUpperCase() === "GOOD" ? "GOOD" : "BAD";
    return { ...r, critique: json.critique, outcome };
  } catch (err) {
    return { ...r, critique: `[Judge error: ${err.message}]`, outcome: "ERROR" };
  }
});

for (const g of graded) console.log(`${g.outcome.padEnd(5)} ${g.id.padEnd(10)} ${g.question}`);
const good = graded.filter((g) => g.outcome === "GOOD").length;
console.log(`\nJudge marked ${good}/${graded.length} GOOD`);

// Write the CSV for the Google Sheet.
const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const header = ["ID", "Category", "Input", "Model Response", "Model Critique", "Model Outcome"];
const rows = graded.map((g) => [g.id, g.category, g.question, g.answer, g.critique, g.outcome].map(cell).join(","));
writeFileSync(path.join(root, `evals/${prefix}alignment.csv`), [header.map(cell).join(","), ...rows].join("\n") + "\n");
console.log(`Written to evals/${prefix}alignment.csv`);
