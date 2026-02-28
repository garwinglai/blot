/**
 * Budget strategy playbook — allocation, scaling, and starting budget guidance.
 * Extends budgetAdequacyPlaybook (which handles threshold/adequacy checks).
 * This playbook handles strategic advice about budgeting.
 *
 * Sources:
 * - Meta Business Help Center: budget recommendations, learning phase
 * - No Best Practices (media buyer, 2024): scaling rules, budget ranges
 * - Jon Loomer: budget minimums, scaling methodology
 * - Industry consensus: 20-30% scaling rule, never double overnight
 *
 * @see budgetAdequacyPlaybook.js — handles threshold checks and adequacy suggestions
 */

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
  - Leads: ~$70-100/day (50 leads at ~$10-15 CPL)
  - Sales: ~$200-350/day (50 purchases at ~$30-50 CPA)
- Testing budget: $30-100/day for 7-14 days. Enough to test 2-3 creatives and get signal.
- If budget is limited: Start with Traffic or Leads (lower event cost), build data, graduate to Sales.

BUDGET ALLOCATION — single vs multi-product:
- Single product: One campaign, one ad set, 3-6 ad variations. All budget concentrated.
- Multi-product (2-3): One campaign, one ad set with Dynamic Creative or separate ads per product. Concentrated budget still helps learning.
- Multi-product (4+): Consider splitting budget. Each ad set needs enough for 50 events/week individually.
- Rule: Fewer ad sets = faster learning. Only split when products serve genuinely different audiences.

SCALING RULES (industry consensus):
- Increase budget by 20-30% every 3-5 days when performance is stable.
- NEVER double budget overnight — this resets learning phase and spikes CPAs.
- Monitor for 48-72 hours after each increase before scaling again.
- If CPA spikes after scaling: pause, wait 24-48 hours, reduce back to previous level.
- Horizontal scaling: Instead of increasing one ad set's budget, duplicate the ad set with same targeting and split budget. Less disruptive to learning.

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
