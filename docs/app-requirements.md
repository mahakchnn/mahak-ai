# Mahak AI: App Requirements

Rules the app code must enforce. These live in code, not in the system prompt.

## Conversations
- The server route is stateless. It receives the visitor's messages with each request and stores no conversation history.
- Conversation history lives in page memory only, not localStorage, so a refresh starts a new chat.
- Cap each conversation at about 10 turns, then show "Start a new chat."
- Clear the chat after 30 minutes of inactivity.
- Show a "New chat" button at all times.

## Request limits
- Rate limit per visitor (for example, 20 messages per hour).
- Cap input length (about 2,000 characters) and the number of messages accepted per request.
- Set a monthly spend limit in the Anthropic Console.

## Metrics
- Vercel Web Analytics for visitors, page views, referrers and countries.
- Log each message to a Google Sheet through an Apps Script webhook: time, visitor ID, conversation ID, question, reply type (answered, go deeper, off-topic, blocked), chip or typed.
- Track chip clicks and contact clicks (email, LinkedIn).
- Visitor ID is a random anonymous ID. Never log IP addresses or personal details.
- The webhook URL is stored in a Vercel environment variable, never in the code.
- Logging must never slow down or break a reply.
- Show under the chat box: "Questions are logged anonymously to improve this assistant."

## Secrets
- The Anthropic API key and webhook URL live only in Vercel environment variables.
- Never commit a .env file.
