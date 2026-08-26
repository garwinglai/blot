/**
 * Education playbook — Meta ads fundamentals for first-time advertisers.
 * Research-backed knowledge for the education intent.
 *
 * Sources:
 * - Meta Business Help Center (official): learning phase, auction, optimization events
 * - Jon Loomer: budget minimums, learning phase deep dive
 * - Cropink (2025–2026): minimum budgets, CPA benchmarks
 *
 * @see https://www.facebook.com/business/help/112167992830700
 * @see https://www.facebook.com/business/help/269269737396981
 * @see https://pubcast.jonloomer.com/when-your-budget-is-just-too-small/
 * @see https://cropink.com/minimum-budget-for-facebook-ads
 */

export const PLAYBOOK_META = {
  summary: "Meta ads explained for someone running them for the first time. Covers the learning stage, how the ad auction decides who wins, and what a realistic budget looks like.",
  usedFor: "Added to the chat when someone asks a beginner question, so the answer comes from Meta's own documentation rather than a guess.",
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "Meta Business Help Center", url: "https://www.facebook.com/business/help/112167992830700", accessed: "2026-01-15" },
    { name: "Meta (Learning Limited)", url: "https://www.facebook.com/business/help/269269737396981", accessed: "2026-01-15" },
    { name: "Jon Loomer", url: "https://pubcast.jonloomer.com/when-your-budget-is-just-too-small/", accessed: "2025-12-15" },
    { name: "Cropink", url: "https://cropink.com/minimum-budget-for-facebook-ads", accessed: "2026-01-15" },
  ],
  valuesToVerify: ["CPC range", "CTR benchmarks", "frequency thresholds"],
};

/**
 * Get education knowledge block for system prompt injection.
 * Covers: learning phase, auction mechanics, key terminology, reading metrics.
 * @returns {string}
 */
export function getEducationBlock() {
  return `
EDUCATION KNOWLEDGE — use this to answer the user's question accurately.

LEARNING PHASE (Meta official):
- Every new or significantly edited ad set enters the "learning phase."
- Meta's algorithm needs ~50 optimization events within a 7-day window to exit learning.
- "Learning limited" status = ad set unlikely to hit 50 events/week. Fix: raise budget or broaden targeting.
- Running longer does NOT compensate — the 50 events must occur within a single 7-day window.
- Significant edits (budget change >20%, audience change, creative swap) reset learning.

AUCTION MECHANICS:
- Meta runs a real-time auction for every ad impression. Three factors determine the winner:
  1. Bid (your budget/bid strategy)
  2. Estimated action rate (how likely THIS user is to take the desired action)
  3. Ad quality (relevance, engagement signals, policy compliance)
- "Total value" = bid x estimated action rate + ad quality. Highest total value wins.
- This is why good creative and targeting matter as much as budget.

ANDROMEDA (Meta's AI Retrieval Engine, rolled out Oct 2025):
- Andromeda pre-screens ads before they enter the auction, matching creative to users based on behavioral signals.
- This shifts Meta ads from audience-first to creative-first. Your creative diversity determines who sees your ads.
- Creative Similarity: if your ads are too similar (>60% overlap), Andromeda suppresses them — your CPMs rise.
- Advantage+ campaigns are now the default for Sales, Leads, and App Promotion. They use Meta's AI for placement, audience, and creative optimization.

KEY TERMINOLOGY:
- CPA (Cost Per Action): What you pay for each desired result (lead, purchase, etc.)
- ROAS (Return On Ad Spend): Revenue / Ad Spend. 3x ROAS = $3 revenue per $1 spent.
- CTR (Click-Through Rate): Clicks / Impressions. Industry average ~1-2% for Meta feed ads.
- CPM (Cost Per 1,000 Impressions): What you pay per 1,000 times your ad is shown. Varies by industry, audience, time of year.
- CPC (Cost Per Click): What you pay per click. Average ~$0.70-$1.01 (Birch 2025).
- Frequency: Average times one person sees your ad. >3 in a week = creative fatigue risk.
- Reach: Unique people who saw your ad. Different from impressions (total views including repeats).
- Ad Set: Container for targeting, budget, schedule, placements. One campaign can have multiple ad sets.
- Campaign Objective: What you're optimizing for (Sales, Leads, Traffic, Awareness, Engagement).

HOW TO READ AD METRICS:
- CTR < 1%: Creative or targeting issue — ad isn't resonating.
- CTR > 2%: Strong creative. Monitor CPA to ensure clicks convert.
- CPA rising over time: Creative fatigue or audience saturation. Refresh creative or expand audience.
- Frequency > 3/week: Same people seeing your ad too often. Expand audience or rotate creative.
- "Learning Limited": Budget too low or audience too narrow for 50 events/week. Not a failure — just Meta telling you optimization is constrained.

Cite these principles when answering. If the user asks something beyond this block, say what you know and suggest they explore further.`;
}

/**
 * Deterministic learning phase explanation for plan documents.
 * Grounded in Meta's official documentation — prevents AI freestyle.
 * @param {Object} params
 * @param {number} params.dailyBudgetCents
 * @param {string} params.objective - e.g. "SALES", "LEADS", "TRAFFIC"
 * @param {number} [params.durationDays]
 * @returns {{ explanation: string, duration_days: number, what_to_expect: string, why_no_changes: string }}
 */
export function getLearningPhaseTemplate({ dailyBudgetCents, objective, durationDays = 14 }) {
  const dailyDollars = (dailyBudgetCents / 100).toFixed(0);
  const totalDollars = ((dailyBudgetCents * durationDays) / 100).toFixed(0);
  const objLabel = { SALES: "purchases", LEADS: "leads", TRAFFIC: "clicks", AWARENESS: "impressions", ENGAGEMENT: "engagements" }[objective] || "results";

  return {
    explanation:
      `When your campaign launches, Meta enters a "learning phase" where it tests different audiences to find who responds best to your ads. ` +
      `The algorithm needs about 50 ${objLabel} within the first 7 days to learn effectively. ` +
      `At $${dailyDollars}/day ($${totalDollars} over ${durationDays} days), Meta will use this budget to test and optimize automatically.`,
    duration_days: 7,
    what_to_expect:
      `During the first 7 days, expect higher costs per ${objLabel.slice(0, -1)} and inconsistent day-to-day results. ` +
      `This is normal — Meta is testing different people to find your best audience. ` +
      `Performance typically stabilizes after the learning phase ends.`,
    why_no_changes:
      `Making changes during the first 7 days (adjusting budget by more than 20%, changing targeting, or swapping creative) ` +
      `resets the learning phase and forces Meta to start over. Let the algorithm learn before optimizing.`,
  };
}

/**
 * Deterministic decision rationale templates for plan documents.
 * Grounded in playbook principles — AI fills in business-specific details.
 * @param {Object} params
 * @param {string} params.objective
 * @param {string} params.audienceType
 * @param {string} params.budgetTier
 * @param {number} params.creativeMixCount
 * @param {string} params.refreshCadence
 * @returns {{ objective: string, targeting: string, budget_split: string, creative_mix: string, refresh_cadence: string }}
 */
export function getDecisionWhyTemplates({ objective, audienceType, budgetTier, creativeMixCount, refreshCadence }) {
  const objReasons = {
    SALES: "Sales objective optimizes for purchases — Meta finds people most likely to buy, not just click.",
    LEADS: "Leads objective optimizes for form submissions — Meta finds people likely to share contact info, building your pipeline.",
    TRAFFIC: "Traffic objective optimizes for clicks — builds pixel data and audience signals at a lower cost per event, preparing for conversion campaigns later.",
    AWARENESS: "Awareness objective maximizes reach — puts your brand in front of the most people at the lowest cost per impression.",
    ENGAGEMENT: "Engagement objective optimizes for interactions — builds social proof and audience data through likes, comments, and shares.",
  };

  const targetingReason = audienceType === "cold" || audienceType === "broad"
    ? "Broad targeting lets Meta's algorithm find your best customers automatically. Meta reported 22.6% lower cost per conversion with broad targeting vs. manual interest stacking (2025)."
    : "Warm/retargeting audience focuses spend on people who already know your brand — higher conversion rates at lower cost.";

  return {
    objective: objReasons[objective] || objReasons.LEADS,
    targeting: targetingReason,
    budget_split: "All budget in one ad set — consolidating budget means Meta learns faster. Each ad set needs ~50 events/week to optimize; splitting budget across multiple ad sets slows learning.",
    creative_mix: `${creativeMixCount} creative variations — enough diversity for Meta's Andromeda system to match different creatives to different audience segments, without spreading budget too thin.`,
    refresh_cadence: `Creative refresh ${refreshCadence} — top performers typically fatigue in 2-4 weeks under Andromeda. Regular refresh maintains performance and prevents rising costs.`,
  };
}
