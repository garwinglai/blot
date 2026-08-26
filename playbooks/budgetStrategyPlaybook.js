/**
 * Budget strategy playbook — allocation, scaling, and starting budget guidance.
 * Extends budgetAdequacyPlaybook (which handles threshold/adequacy checks).
 * This playbook handles strategic advice about budgeting.
 *
 * Sources:
 * - Meta Business Help Center: budget recommendations, learning phase
 * - No Best Practices (media buyer, 2024): scaling rules, budget ranges
 * - Jon Loomer: budget minimums, scaling methodology
 * - Industry consensus: 10-20% scaling rule, 30% hard ceiling, never double overnight
 *
 * @see budgetAdequacyPlaybook.js — handles threshold checks and adequacy suggestions
 */

export const PLAYBOOK_META = {
  summary: "How to split a budget across campaigns and how fast to raise it. The short version is go up 10 to 20 percent at a time and never double overnight, because a big jump throws Meta back into learning and restarts the guessing.",
  usedFor: "Added to the chat when someone asks a budget question, so Blot answers from researched guidance instead of inventing a number.",
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "Meta Business Help Center", url: "https://www.facebook.com/business/help/112167992830700", accessed: "2026-01-15" },
    { name: "No Best Practices", url: "https://nobestpractices.co/2024/07/28/am-i-spending-enough-on-meta-ads/", accessed: "2025-12-15" },
    { name: "Jon Loomer", url: "https://pubcast.jonloomer.com/when-your-budget-is-just-too-small/", accessed: "2025-12-15" },
  ],
  valuesToVerify: ["CPC range", "CPL range", "CPA range", "scaling percentages"],
};

/**
 * Get budget strategy knowledge block for system prompt injection.
 * Covers: starting budgets, allocation, scaling rules.
 * @returns {string}
 */
export function getBudgetStrategyBlock() {
  return `
BUDGET STRATEGY KNOWLEDGE — use this to answer the user's question accurately.

STARTING BUDGET RECOMMENDATIONS:
- Absolute minimum (Meta technical): ~$1-5/day per ad set. But this won't generate enough data.
- Realistic minimum for learning: Budget should support 50 optimization events in 7 days.
  - Traffic: ~$6-10/day (50 clicks at ~$0.85-$1 CPC)
  - Leads: ~$70-150/day (50 leads at ~$10-20 CPL; Lead Ad forms are cheapest, landing page conversions can be $20-30+)
  - Sales: ~$200-350/day (50 purchases at ~$30-50 CPA)
- Testing budget: $30-100/day for 7-14 days. Enough to test 2-3 creatives and get signal.
- If budget is limited: For product/e-commerce businesses, stay on Sales — slower learning beats wrong signal (clickers ≠ buyers). For service/SaaS, consider Leads (lower event cost than Sales).

BUDGET ALLOCATION — single vs multi-product:
- Single product: One campaign, one ad set, 3-5 diverse creatives (vary angle + format). All budget concentrated.
- Multi-product (2-3): One campaign, one ad set with Dynamic Creative or separate ads per product. Concentrated budget still helps learning.
- Multi-product (4+): Consider splitting budget. Each ad set needs enough for 50 events/week individually.
- Rule: Fewer ad sets = faster learning. Only split when products serve genuinely different audiences.
- Creative testing budget: allocate 70% to proven winners, 20% to variations of winners, 10% to new concepts.

ANDROMEDA CAMPAIGN STRUCTURE (2025-2026):
- Default to Advantage+ campaigns (Sales, Leads, App Promotion). Meta's AI distributes budget to best-performing placements and audiences automatically.
- 1 campaign, 1-2 ad sets, broad targeting. Let Andromeda find your audience through creative signals.
- Interest-based targeting is largely obsolete — broad targeting outperforms manual interest stacking in most cases.
- Exception: geo-restricted businesses (local shops) or regulated industries may still benefit from manual targeting signals.

SCALING RULES (industry consensus):
- Increase budget by 10-20% every 2-3 days when performance is stable (never exceed 30% in a single increase).
- NEVER double budget overnight — this resets learning phase and spikes CPAs.
- Wait at least 48 hours after each increase before scaling again.
- If CPA spikes after scaling: pause, wait 24-48 hours, reduce back to previous level.

WHEN TO INCREASE BUDGET:
- CPA is stable or declining for 3+ consecutive days
- ROAS is above break-even for 5+ consecutive days
- You've exhausted less than 50% of your target audience (check frequency — if < 2/week, room to scale)
- Creative performance is consistent (CTR stable, no fatigue signals)

WHEN TO DECREASE BUDGET:
- CPA has increased 30%+ over 3 days with no creative changes
- Frequency > 3/week — audience is saturated
- ROAS dropped below break-even for 3+ days
- After a major scaling increase that destabilized performance

BUDGET SPLIT BY FUNNEL STAGE (full-funnel campaigns):
- Prospecting (cold): 60-70% of budget — find new customers
- Retargeting (warm): 20-30% of budget — re-engage visitors, cart abandoners
- Retention (hot): 5-10% of budget — upsell existing customers
- Adjust based on your funnel health: if top of funnel is weak, increase cold; if conversions are strong, push more to retargeting.

Cite these principles when answering. Tailor to the user's specific budget and business context when known.`;
}
