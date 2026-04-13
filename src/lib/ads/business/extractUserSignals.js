/**
 * Rule-based extraction of user signals from conversation history.
 *
 * Scans user messages for creative angles, hooks, audience hints, and
 * constraints that should influence the plan. No LLM call — just keyword
 * matching and pattern extraction.
 *
 * These signals are stored in plan_data.user_signals and read during the
 * creative phase to personalize generated content.
 */

const ANGLE_KEYWORDS = {
  benefit: ["benefit", "helps with", "solves", "results", "transformation"],
  promo: ["promo", "discount", "sale", "deal", "offer", "coupon", "free shipping"],
  social_proof: ["testimonial", "review", "customer said", "5 star", "people love"],
  curiosity: ["curious", "mystery", "secret", "discover", "reveal"],
  lifestyle: ["lifestyle", "day in the life", "aesthetic", "vibe"],
  comparison: ["vs", "versus", "compared to", "better than", "competitor"],
  authority: ["expert", "certified", "award", "featured in", "as seen"],
  stat_driven: ["stat", "percent", "number", "data", "study"],
  urgency: ["urgent", "limited", "last chance", "running out", "deadline", "ends"],
  before_after: ["before and after", "before/after", "transformation"],
};

const HOOK_PATTERNS = [
  /(?:hook|opening|start with|lead with|try)[:\s]+["'](.+?)["']/i,
  /["'](.{5,60})["']\s*(?:as a hook|for the hook|works well)/i,
];

const AUDIENCE_PATTERNS = [
  /(?:our (?:customers|audience|buyers|users) are (?:mostly|mainly|typically|usually))\s+(.+?)(?:\.|,|$)/i,
  /(?:targeting|target|reach|aimed at)\s+(.+?)(?:\.|,|$)/i,
  /(?:moms?|dads?|parents?|women|men|teens?|seniors?|millennials?|gen[- ]?z)\s*(?:aged?|between)?\s*(\d+[-–]\d+)?/i,
];

const CONSTRAINT_PATTERNS = [
  /(?:don'?t|do not|never|avoid|no)\s+(?:use|include|show|put|add)\s+(.+?)(?:\.|,|$)/i,
  /(?:stay away from|keep away from)\s+(.+?)(?:\.|,|$)/i,
  /(?:must|always|make sure to)\s+(?:include|use|show|have)\s+(.+?)(?:\.|,|$)/i,
];

/**
 * @param {Array<{ role: string, content: string }>} history - Chat messages
 * @returns {{ mentioned_angles: string[], mentioned_hooks: string[],
 *             audience_hints: string[], constraints: string[] }}
 */
export function extractUserSignals(history) {
  const userMessages = (history || [])
    .filter(m => m && m.role === "user" && m.content)
    .map(m => m.content);

  const mentionedAngles = new Set();
  const mentionedHooks = [];
  const audienceHints = [];
  const constraints = [];

  for (const text of userMessages) {
    const lower = text.toLowerCase();

    // Angle detection
    for (const [angle, keywords] of Object.entries(ANGLE_KEYWORDS)) {
      if (keywords.some(kw => lower.includes(kw))) {
        mentionedAngles.add(angle);
      }
    }

    // Hook extraction
    for (const pattern of HOOK_PATTERNS) {
      const match = text.match(pattern);
      if (match?.[1] && !mentionedHooks.includes(match[1])) {
        mentionedHooks.push(match[1]);
      }
    }

    // Audience hints
    for (const pattern of AUDIENCE_PATTERNS) {
      const match = text.match(pattern);
      if (match) {
        const hint = (match[1] || match[0]).trim();
        if (hint.length > 3 && hint.length < 100 && !audienceHints.includes(hint)) {
          audienceHints.push(hint);
        }
      }
    }

    // Constraints
    for (const pattern of CONSTRAINT_PATTERNS) {
      const match = text.match(pattern);
      if (match?.[1]) {
        const constraint = match[1].trim();
        if (constraint.length > 3 && constraint.length < 100 && !constraints.includes(constraint)) {
          constraints.push(constraint);
        }
      }
    }
  }

  return {
    mentioned_angles: Array.from(mentionedAngles),
    mentioned_hooks: mentionedHooks.slice(0, 5),
    audience_hints: audienceHints.slice(0, 5),
    constraints: constraints.slice(0, 5),
  };
}
