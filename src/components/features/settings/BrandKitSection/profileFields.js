/**
 * The Business tab fields that edit in a drawer, and what each drawer says. The hint is what
 * Blot needs from the field (improveProfileField holds the same goals for the rewrite), and the
 * examples show the shape of a good one for any kind of business.
 */
export const PROFILE_FIELDS = {
  business_description: {
    title: "Description",
    hint: "What you sell, who buys it, and how they buy.",
    prompt: "Blot reads this before every campaign. Say what you sell and how a sale happens.",
    placeholder: "We help businesses do amazing things...",
    examples: [
      "Roof repair and replacement for homes in the Austin area. Homeowners book a free inspection, then get a written quote.",
      "Hand-poured soy candles sold online and shipped across the US. Most orders are gifts.",
    ],
  },
  target_audience: {
    title: "Audience",
    hint: "Who buys, and what makes them look for you.",
    prompt: "Blot writes every ad to these people. Say who they are and what sends them looking.",
    placeholder: "Small business owners, busy professionals...",
    examples: [
      "Homeowners with an older roof, usually after a storm or before selling. They want it fixed fast and without an upsell.",
      "People buying a gift for a friend or their mom, often last minute. They want it to feel personal and arrive on time.",
    ],
  },
};
