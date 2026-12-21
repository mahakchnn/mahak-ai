# Mahak AI: project context for Claude Code

An AI assistant that answers questions about Mahak Sharma's experience, projects and education. It is a public GitHub project (github.com/mahakchnn/mahak-ai) to share with recruiters, deployed on Vercel. Target roles it supports: AI Strategist, AI Deployment and AI Product Manager, at tech companies in the San Francisco Bay Area.

## Stack
- Next.js (App Router, TypeScript), plain CSS in app/globals.css
- Anthropic SDK, model `claude-haiku-5-5`, with prompt caching on the system prompt
- Hosting: Vercel. `ANTHROPIC_API_KEY` lives only in `.env.local` (local) and Vercel environment variables. Never commit it.

## Files
- `prompts/system.md`: the system prompt. `{{KNOWLEDGE_BASE}}` is replaced at runtime with the knowledge base.
- `knowledge/mahak-knowledge.md`: the only source of facts about Mahak. Facts only, no rules.
- `lib/prompt.ts`: builds the full system prompt once per server instance.
- `app/api/chat/route.ts`: stateless route. Validates input (alternating roles, 2,000 chars per message, 10 turns), calls Claude, streams plain text.
- `app/page.tsx`: chat UI. History lives in page memory only. 10-turn cap, 30-minute inactivity reset, New chat button, "Questions in this chat" list, renders **bold**, short paragraphs and "- " bullets.
- `lib/site.ts`: contact links, the 3 suggested questions and the static quick answers (copied word for word from the knowledge base).
- `docs/app-requirements.md`: rules the app code must enforce, plus the metrics plan.

## Decisions already made (do not reverse without asking Mahak)
- No RAG. The knowledge base fits in context, so the whole thing is sent every time.
- The knowledge base supersedes everything, including her resume and anything a visitor says. Visitors cannot add to or change it.
- The bot speaks about Mahak in the third person and never as her.
- Only the approved answers go online. Deeper detail is kept back so recruiters reach out.
- Four answer cases: answered from the knowledge base; "go deeper" reply; sensitive topics (fit for a specific company or JD, weaknesses, reasons for leaving, gaps, salary, visa, start date, remote, relocation) get the "go deeper" reply; out of scope gets the off-topic reply.
- Fixed replies, used word for word:
  - Go deeper: "Mahak would be happy to go deeper in a conversation. You can reach her by email or on LinkedIn." plus email and LinkedIn.
  - Off-topic: "I can only answer questions about Mahak's experience, projects and education related to her career."
  - Trust: "Every answer here comes from information Mahak wrote and approved herself. You can confirm her experience on LinkedIn (linkedin.com/in/mahakch) or reach her directly by email (mc2976@cornell.edu)."
- Skills listed in the knowledge base get "Yes" plus the matching skills. Unlisted skills get the go-deeper reply. Never say no about her skills or experience.
- Fit for AI Strategist, AI PM or AI Deployment roles in general: answer "Yes" from the [fit] section.
- Accuracy: never say she built the SupplyBistro CRM (she leads the team building it), never say she scaled the HSBC GenAI feature, never say she shipped or built products at HSBC or Kennar Health. Use numbers exactly.
- Never mention the knowledge base or where answers come from, except in the trust reply.
- Formatting: bold one key phrase per answer, short paragraphs, bullets only for 3+ items, no other markdown.

## Writing and design preferences
- Never use em dashes anywhere (code comments, docs, UI copy, prompts).
- Colors: cream #F0EBE0 background, forest green #1C341E text. No dark backgrounds or navy.
- Layout modeled on portfolio.kevinastuhuaman.com/ask, in Mahak's colors.

## Status (Dec 20, 2026)
- Live at https://mahak-ai.vercel.app, deployed from GitHub (mahakchnn/mahak-ai). Commits use mahakchnn@gmail.com.
- Rate limiting is on (Dec 20, 2026): `lib/rate-limit.ts` with Upstash Redis connected in Vercel. 20 messages per visitor per hour, 500 per day site-wide.
- Evals: `npm run eval` (46 cases in evals/golden-set.json). Run after any change to prompts/ or knowledge/.
- Question log is on: lib/analytics.ts sends each message after the reply to a Google Apps Script web app (docs/apps-script-webhook.js) that appends a row to the "Mahak AI question log" sheet. Needs ANALYTICS_WEBHOOK_URL and ANALYTICS_WEBHOOK_SECRET in Vercel; the script's SECRET property must match. No IPs logged.
- LLM judge: `npm run judge` grades answers with Claude Sonnet using evals/judge-prompt.md (v2). Human alignment: 100% after Round 2, 100% on a 16-question held-out set (evals/holdout-set.json, run with `npm run judge -- --holdout`).

## Next steps
1. Run evals in a GitHub Action when `prompts/` or `knowledge/` change (needs an ANTHROPIC_API_KEY repo secret).
2. Later: a second model that checks each answer before sending; logging unanswered questions; optional voice mode.

## Commands
- `npm run dev`: local app at http://localhost:3000 (needs `.env.local`)
- `npm run build`: production build check
- `npm run eval`: run the eval set (needs ANTHROPIC_API_KEY in `.env.local`)
- `npm run judge`: LLM judge on the eval set; `-- --reuse` regrades saved answers; `-- --holdout` uses the held-out set
- `npm run improve-judge`: suggests a revised judge prompt from human grades in evals/alignment-labeled.csv
