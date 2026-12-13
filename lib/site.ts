export const CONTACT = {
  email: "mc2976@cornell.edu",
  linkedin: "https://linkedin.com/in/mahakch",
  github: "https://github.com/mahakchnn/mahak-ai",
};

export const SUGGESTED = [
  "What kind of operator is Mahak?",
  "What is Mahak doing right now?",
  "What roles is she looking for?",
];

// Static answers taken word for word from knowledge/mahak-knowledge.md.
export const QUICK_ANSWERS: { q: string; intro: string; points: string[] }[] = [
  {
    q: "What did she do at HSBC?",
    intro:
      "As a Product Delivery Manager in digital channel transformation, Mahak brought AI and digital channels live for customer service in a highly regulated global bank.",
    points: [
      "GenAI chat summarization: led launch readiness for HSBC's first generative AI feature for contact center agents. The UK became the first market approved under HSBC's Responsible AI policy, with 80% agent adoption in two weeks.",
      "WhatsApp banking: built the business case and led the launch of WhatsApp banking, cutting cost-to-serve by $3.6M.",
      "Planning and delivery tracking: introduced tracking of planned versus delivered work, giving senior leaders transparency into delivery and planning gaps. Earned her HSBC's Stakeholder Recognition Award.",
      "Cloud migration: led the move of chat services to Google Cloud for 5 of 30 markets, all live on schedule and fully compliant.",
    ],
  },
  {
    q: "What did she do at Kennar Health?",
    intro:
      "As the first business hire at an early-stage healthtech startup, Mahak led customer discovery ahead of the company's first proof of concept.",
    points: [
      "Mapped workflows across 20+ healthcare providers in 3 segments, including hospitals, doctors and payers, to find where AI could take on manual work.",
      "Worked closely with engineering to shape the proof of concept around those workflows, and turned her findings into segment-specific value cases.",
    ],
  },
  {
    q: "Has she led teams?",
    intro: "Yes. Mahak has led cross-functional teams at both enterprise and startup level.",
    points: [
      "SupplyBistro: directed a 6-member team of engineers, QA and product analysts on the Stripe payments integration, and organized about 35 interns into pods.",
      "HSBC: directed 4 workstreams as program lead, coordinating engineering, compliance and operations across web, mobile chat, chatbot and click-to-call channels.",
    ],
  },
];
