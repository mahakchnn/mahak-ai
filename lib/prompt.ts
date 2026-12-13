import { readFileSync } from "fs";
import path from "path";

// Built once per server instance. The system prompt and knowledge base never change
// at runtime, which keeps the prompt prefix identical across requests so caching works.
const systemTemplate = readFileSync(path.join(process.cwd(), "prompts", "system.md"), "utf8");
const knowledgeBase = readFileSync(path.join(process.cwd(), "knowledge", "mahak-knowledge.md"), "utf8");

export const SYSTEM_PROMPT = systemTemplate.replace("{{KNOWLEDGE_BASE}}", knowledgeBase.trim());
