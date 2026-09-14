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

