/**
 * Funnel strategy playbook — cold/warm/hot audience progression.
 * Research-backed retargeting windows and budget allocation by stage.
 *
 * Sources:
 * - Meta Business Help Center: Custom Audiences, retargeting
 * - Industry consensus: retargeting windows, funnel budget splits
 * - Jon Loomer: audience segmentation, retargeting strategy
 */

export const PLAYBOOK_META = {
  summary: "How to move someone from never having heard of you, to interested, to ready to buy. Covers how long to keep showing ads to a past visitor and how much budget each stage deserves.",
  usedFor: "Added to the chat when someone asks a general marketing or funnel question.",
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "Meta Business Help Center", url: "https://www.facebook.com/business/help/", accessed: "2026-01-15" },
    { name: "Jon Loomer", url: "https://pubcast.jonloomer.com", accessed: "2025-12-15" },
  ],
  valuesToVerify: ["retargeting windows", "funnel budget splits"],
};

/**
 * Get funnel strategy knowledge block for system prompt injection.
 * Covers: cold → warm → hot progression, retargeting windows, budget allocation.
 * @returns {string}
 */
export function getFunnelStrategyBlock() {
  return `
FUNNEL STRATEGY KNOWLEDGE — use this to answer the user's question accurately.

COLD → WARM → HOT PROGRESSION:
- Cold audience: Never heard of you. Broad targeting, interest-based, or lookalike audiences.
  - Goal: Introduce brand, create awareness, drive initial engagement
  - Creative: Hook-heavy, benefit-led, curiosity-driven. Must earn attention.
  - Objective: Awareness, Traffic, or Leads (depending on budget)

- Warm audience: Engaged but hasn't converted. Website visitors, video viewers, social engagers.
  - Goal: Build trust, overcome objections, drive consideration
  - Creative: Social proof, testimonials, product demos, deeper value props
  - Objective: Leads or Sales

- Hot audience: Ready to buy. Cart abandoners, recent visitors, past purchasers (for upsell).
  - Goal: Convert, close, upsell
  - Creative: Urgency, scarcity, direct offers, reminder ads
  - Objective: Sales

RETARGETING WINDOWS (audience segmentation):
- 1-3 days: Most valuable. People who visited recently. Highest intent. Serve strong offers.
- 3-7 days: Still warm. Product-focused ads, social proof, testimonials.
- 7-14 days: Cooling. Broader messaging, address objections, share reviews.
- 14-30 days: Needs reactivation. New angles, different creative, broader value props.
- 30+ days: Cold-ish. Only retarget if they had deep engagement (add to cart, began checkout). Otherwise, treat as cold.

KEY RULE: Shorter windows = smaller audiences but higher conversion rates. Budget accordingly.

BUDGET ALLOCATION BY FUNNEL STAGE:
- New brand / no pixel data: 100% cold (prospecting). Build pixel data first.
- Early stage (< 1,000 website visitors/month):
  - 80% cold, 20% warm retargeting
- Growth stage (1,000-10,000 visitors/month):
  - 60-70% cold, 20-30% warm, 5-10% hot
- Mature (10,000+ visitors/month):
  - 50-60% cold, 25-30% warm, 10-15% hot

COMMON MISTAKES:
- Spending too much on retargeting with a tiny audience → frequency spikes, burns out quickly
- No cold traffic → retargeting pool shrinks over time, performance declines
- Same creative for all funnel stages → cold audience sees "Buy now" (too aggressive), hot audience sees "Learn about us" (too passive)
- Retargeting window too broad (30 days when you should use 7) → diluted audience quality

Cite these principles when answering. Tailor to the user's business stage and audience size when known.`;
}
