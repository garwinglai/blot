/**
 * Strategic advice playbook — objective/strategy decision framework.
 * Research-backed guidance for choosing campaign objectives and strategies.
 *
 * Sources:
 * - Meta Business Help Center: campaign objectives, best practices
 * - Industry standard frameworks: awareness → consideration → conversion funnel
 * - Meta (2025–2026): Advantage+ campaigns, simplified objectives
 */

/**
 * Get strategic advice knowledge block for system prompt injection.
 * Covers: objective selection, strategy by business stage, when to switch.
 * @returns {string}
 */
export function getStrategicAdviceBlock() {
  return `
STRATEGIC ADVICE KNOWLEDGE — use this to answer the user's question accurately.

OBJECTIVE SELECTION FRAMEWORK:
- Awareness: Brand new to market, launching a new product/brand, or need to reach as many people as possible. Optimizes for reach and impressions. Cheapest per impression, but no direct conversions.
- Traffic: Want website visitors. Good for building pixel data before running conversion campaigns. ~$0.50-$1.50 per click average.
- Engagement: Want likes, comments, shares, video views. Good for social proof and content amplification. Not for direct sales.
- Leads: Want form fills, sign-ups, contact info. Meta optimizes for people likely to submit. ~$5-$30 per lead depending on industry.
- Sales: Want purchases. Requires pixel with purchase events. Meta needs ~50 purchases/week to optimize. Most expensive per event but highest ROAS potential.

DECISION TREE — which objective to choose:
1. Do you have a functioning pixel with conversion events? No → start with Traffic or Leads to build data.
2. Can your budget support 50 optimization events/week? Calculate: (your budget x 7) / expected CPA. If < 50, drop one level (Sales → Leads → Traffic).
3. Are you launching a brand new product with no audience? Consider: Awareness first (2-4 weeks), then retarget engaged users with Leads/Sales.
4. Do you have an email list or existing customers? Use Custom Audiences for warm retargeting with Sales objective.

STRATEGY BY BUSINESS STAGE:
- Pre-launch (no sales yet): Awareness + Traffic to build pixel data and social proof. Budget: start low ($10-30/day).
- Launch (first 30 days): Leads or Traffic with broad targeting. Let Meta find your audience. Budget: $30-100/day.
- Growth (consistent sales): Sales objective, scale budget 20-30% every 3-5 days. Test new audiences and creatives.
- Mature (established brand): Full funnel — Awareness (top), Traffic/Leads (middle), Sales (bottom). 60% prospecting, 40% retargeting.

WHEN TO SWITCH OBJECTIVES:
- Traffic → Leads: When pixel has enough click data (1,000+ events) and you want more qualified actions.
- Leads → Sales: When you have 50+ leads/week consistently and want to optimize for purchases.
- Any → Awareness: When frequency > 3/week across all ad sets — you've saturated your converting audience, need to expand the top of funnel.
- Key rule: Don't switch objectives mid-learning-phase. Wait for 50 events or 7 days, whichever comes first.

Cite these principles when answering. Tailor to the user's specific business context when known.`;
}
