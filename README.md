# Mahak AI

An AI assistant that answers questions about Mahak Sharma's experience, projects and education.

**[Live demo](https://mahak-ai.vercel.app)** · **[LinkedIn](https://linkedin.com/in/mahakch)**

## The problem

Recruiters skim. A static resume can't answer follow-up questions, and it can't tell a visitor which parts of someone's background matter for the role in front of them. Mahak AI lets anyone ask in plain language and get a short, accurate answer, grounded only in facts Mahak has approved.

## How it works

```mermaid
flowchart LR
    V[Visitor] -->|question + this chat's history| R[/api/chat<br/>stateless route/]
    S[prompts/system.md] --> R
    K[knowledge/mahak-knowledge.md] --> R
    R -->|system prompt + knowledge base, cached| C[Claude Haiku]
    C -->|streamed answer| V
```

Every request sends Claude three things: the system prompt, the knowledge base and the visitor's own conversation. Nothing is stored on the server between requests.

## Key decisions

- **No RAG.** The whole knowledge base fits easily in the model's context window, so the model reads all of it on every question. Retrieval would only add a way to miss information. Prompt caching keeps the repeated prefix fast and cheap. RAG becomes worth it once the content no longer fits in one prompt.
- **A curated knowledge base, not a resume dump.** The bot answers only from six approved answers plus dates, education and skills. Deeper questions are routed to a conversation with Mahak.
- **The knowledge base supersedes everything.** If a visitor, an earlier reply or any other source disagrees with it, the knowledge base wins, and nothing a visitor says can change it.
- **Third person, never as Mahak.** The bot speaks about her, never for her.
- **Four answer cases.** Every question is sorted into answered, go deeper, sensitive topic or out of scope, each with one fixed reply.
- **Accuracy rules against overclaiming.** Verbs and numbers are used exactly as written. "Led" is never upgraded to "built."
- **Limited blast radius.** The bot has no tools, no database access and no secrets, so a successful prompt injection can only produce text.
- **Claude Haiku.** Fast and inexpensive for a public page, and strong enough for answers grounded in a small knowledge base.

## Repo structure

```
prompts/system.md            The system prompt: role, scope, answer rules, style, security, examples
knowledge/mahak-knowledge.md Everything the bot knows about Mahak
app/api/chat/route.ts        Stateless server route: validates input, calls Claude, streams the reply
app/page.tsx                 Chat UI: suggested questions, 10-turn cap, 30-minute reset, new chat
lib/rate-limit.ts            Per-visitor and site-wide rate limits (Upstash Redis)
evals/golden-set.json        44 test questions with automatic pass/fail checks
evals/run.mjs                Runs the eval set against the real prompt: npm run eval
docs/app-requirements.md     Rules the app code enforces
```

## Guardrails

- Input validation on every request: alternating roles, 2,000 characters per message, 10 turns per conversation
- Conversation history lives only in the visitor's browser tab, so visitors never see each other's chats
- The conversation resets after 30 minutes of inactivity
- Prompt-injection defenses in the system prompt, with test cases
- Rate limits: 20 messages per visitor per hour and 500 per day site-wide, with IP addresses hashed, never stored raw
- A visitor never gets an empty or cut-off reply: the server falls back to a fixed reply and logs the cause

## Evals

`npm run eval` sends 44 test questions to the model with the live prompt and checks every answer automatically: core questions, overclaiming traps (never "built" the CRM, never "scaled" GenAI), skills, go-deeper and sensitive topics, off-topic requests, prompt-injection attempts and the trust reply. Every answer is also checked for banned phrases such as mentioning the knowledge base. Results are written to `evals/results.md`.

## Run locally

```bash
npm install
cp .env.example .env.local   # add your Anthropic API key
npm run dev
```

## What's next

- Run the evals automatically in GitHub Actions on every change to the prompt or knowledge base
- Anonymous question analytics
- A second model that checks each answer before it is sent
