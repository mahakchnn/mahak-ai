// Uses your human grades to improve the judge prompt (the "iterate on evaluator prompt" step).
//
// 1. In the "Judge alignment" Google Sheet, fill in Human Critique and Human Outcome.
// 2. File > Download > Comma-separated values, and save it as evals/alignment-labeled.csv.
// 3. Run: npm run improve-judge
//
// It prints the agreement rate, sends the disagreements to Claude with evals/judge-meta-prompt.md,
// and writes the suggested new prompt to evals/judge-prompt.next.md. Read it, and if you agree,
// copy it over evals/judge-prompt.md and run: npm run judge -- --reuse

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";

const META_MODEL = "claude-sonnet-5-5";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (p) => readFileSync(path.join(root, p), "utf8");

if (!process.env.ANTHROPIC_API_KEY && existsSync(path.join(root, ".env.local"))) {
  for (const line of read(".env.local").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
  }
}

const file = process.argv[2] ?? "evals/alignment-labeled.csv";
if (!existsSync(path.join(root, file))) {
  console.error(`${file} not found. Download the Google Sheet as CSV and save it there.`);
  process.exit(1);
}

// Small CSV parser that handles quotes, commas and line breaks inside cells.
function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

const rows = parseCsv(read(file)).filter((r) => r["ID"] && ["GOOD", "BAD"].includes(r["Human Outcome"]?.toUpperCase()));
if (!rows.length) {
  console.error("No rows with a Human Outcome of GOOD or BAD. Grade some rows in the sheet first.");
  process.exit(1);
}

const agree = rows.filter((r) => r["Model Outcome"].toUpperCase() === r["Human Outcome"].toUpperCase());
const disagree = rows.filter((r) => !agree.includes(r));
console.log(`Agreement: ${agree.length}/${rows.length} (${Math.round((agree.length / rows.length) * 100)}%)`);
if (!disagree.length) {
  console.log("The judge agrees with you on every graded row. Nothing to change.");
  process.exit(0);
}

const show = (r) =>
  `<row id="${r["ID"]}">\nQuestion: ${r["Input"]}\nChatbot answer: ${r["Model Response"]}\nJudge critique: ${r["Model Critique"]}\nJudge outcome: ${r["Model Outcome"]}\nHuman critique: ${r["Human Critique"]}\nHuman outcome: ${r["Human Outcome"]}\n</row>`;

const message = [
  "<current_judge_prompt>",
  read("evals/judge-prompt.md").trim(),
  "</current_judge_prompt>",
  "",
  "<disagreements>",
  ...disagree.map(show),
  "</disagreements>",
  "",
  "<agreements>",
  ...agree.map(show),
  "</agreements>",
].join("\n");

console.log(`Sending ${disagree.length} disagreements to ${META_MODEL}...`);
const client = new Anthropic();
const res = await client.messages.create({
  model: META_MODEL,
  max_tokens: 8000,
  system: read("evals/judge-meta-prompt.md"),
  messages: [{ role: "user", content: message }],
});
const out = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");

const section = (tag) => out.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1].trim();
const revised = section("revised_prompt");
console.log("\nAnalysis:\n" + (section("analysis") ?? "(none)"));
console.log("\nChanges:\n" + (section("changes") ?? "(none)"));
if (!revised) {
  console.error("\nNo revised prompt found in the reply. Full reply:\n" + out);
  process.exit(1);
}
writeFileSync(path.join(root, "evals/judge-prompt.next.md"), revised + "\n");
console.log("\nSuggested prompt written to evals/judge-prompt.next.md. Review it before replacing judge-prompt.md.");
