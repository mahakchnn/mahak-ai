export const CONTACT = {
  email: "mc2976@cornell.edu",
  linkedin: "https://linkedin.com/in/mahakch",
  github: "https://github.com/mahakchnn/mahak-ai",
};

// The first message on the page. It is shown only in the UI and never sent to the model.
export const OPENING =
  "Mahak works in AI strategy and operations from a global bank to zero-to-one startups.";
export const OPENING_ASK = "Ask anything about her career.";

// Suggested questions. Every one is checked in evals/golden-set.json to get a real answer,
// never the go-deeper or off-topic reply, so a suggestion never leads to a dead end.
export const QUESTIONS = {
  fit: "Is she a fit for AI Strategist or AI PM roles?",
  ai: "What has she done with AI?",
  now: "What is she doing now?",
  hsbc: "What did she do at HSBC?",
  kennar: "What did she do at Kennar Health?",
  teams: "Has she led teams?",
  roles: "What roles is she looking for?",
  study: "Where did she study?",
} as const;

export type QuestionKey = keyof typeof QUESTIONS;

// Shorter chip labels where the full question is long. The full question is what gets sent.
export const LABELS: Partial<Record<QuestionKey, string>> = {
  fit: "Fit for AI Strategist or AI PM roles?",
};

export const START: QuestionKey[] = ["fit", "ai", "now"];

// What to suggest after each answer, in order of preference. Questions already asked are skipped.
export const NEXT: Record<QuestionKey, QuestionKey[]> = {
  fit: ["ai", "teams", "now"],
  ai: ["hsbc", "kennar", "fit"],
  now: ["teams", "ai", "roles"],
  hsbc: ["teams", "kennar", "fit"],
  kennar: ["fit", "hsbc", "roles"],
  teams: ["now", "hsbc", "fit"],
  roles: ["fit", "ai", "teams"],
  study: ["fit", "ai", "now"],
};

// Used after a typed question, since the UI cannot tell what it was about.
export const FALLBACK_NEXT: QuestionKey[] = ["fit", "ai", "now", "teams", "hsbc", "kennar", "roles", "study"];
