/**
 * Meta Updates Playbook — chronological feed of recent Meta announcements
 * and platform behavior changes that affect campaign strategy.
 *
 * This is a manually-maintained K-block. The strategist agent injects it
 * when discussing Meta-current behavior, and is instructed to call
 * web_search to verify any specific claim before stating it as fact.
 *
 * Update cadence: when a major Meta announcement drops (algorithm shift,
 * new campaign type, placement change, ad-policy update). Bump
 * lastReviewed when reviewing for staleness.
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-05-06",
  nextReviewDue: "2026-08-06",
  sources: [
    { name: "Meta Business Help Center", url: "https://www.facebook.com/business/help/", accessed: "2026-05-06" },
    { name: "Meta for Developers — Marketing API", url: "https://developers.facebook.com/docs/marketing-api/", accessed: "2026-05-06" },
    { name: "Meta Newsroom (Advantage+)", url: "https://about.fb.com/news/", accessed: "2026-05-06" },
  ],
  valuesToVerify: ["specific Andromeda lift percentages", "Advantage+ availability by account type"],
};

/**
 * Recent updates as a chronological feed. Most-recent first. Each entry:
 *   - date: announcement date
 *   - topic: short tag for matching
 *   - summary: 1-3 sentences
 *   - implication: how it changes Blot's strategy
 *   - verify: things the agent should web_search before staking on this
 */
const UPDATES_FEED = [
  {
    date: "2025-Q4",
    topic: "Andromeda creative-as-targeting",
    summary:
      "Meta's Andromeda algorithm uses creative content (hooks, visuals, copy) " +
      "as the primary signal for matching ads to audiences. Manual interest " +
      "stacking is largely obsolete — broad targeting + creative diversity now " +
      "outperforms narrow-interest campaigns.",
    implication:
      "Default to Advantage+ Audience or broad targeting for cold/prospecting. " +
      "Invest budget into creative variation (3-5 distinct angles per ad set), " +
      "not narrower interest layers. Match creative count to budget — don't " +
      "spread $15/day across 20 creatives.",
    verify: [
      "Specific lift percentages cited in Meta announcements",
      "Whether Advantage+ Audience is universally available for this account",
    ],
  },
  {
    date: "2025-08",
    topic: "Advantage+ Shopping Campaigns expansion",
    summary:
      "Advantage+ Shopping Campaigns (ASC) availability expanded to most DTC " +
      "accounts. ASC consolidates prospecting + retargeting + DPA into a " +
      "single campaign that Meta auto-balances based on real-time signal.",
    implication:
      "For e-commerce, ASC is often the right default rather than separate " +
      "prospecting and retargeting campaigns — especially when budget is below " +
      "$200/day. Don't recommend manual full-funnel splits for sub-$200/day " +
      "DTC users without a strong reason.",
    verify: [
      "ASC availability for the user's specific ad account",
      "Latest performance comparisons vs manual full-funnel",
    ],
  },
  {
    date: "2024-2025",
    topic: "iOS attribution + CAPI emphasis",
    summary:
      "Post-iOS 14.5 attribution gaps persist. Meta's Conversions API (CAPI) " +
      "is now effectively required for accurate optimization on Sales-objective " +
      "campaigns. Without CAPI, Meta's pixel sees 30-50% of conversions, " +
      "starves the algorithm, and inflates reported CPA.",
    implication:
      "If a Sales campaign user lacks CAPI, surface this BEFORE recommending " +
      "Sales objective. Either help them set up CAPI or switch to Leads/Traffic " +
      "until they do. CPA projections without CAPI should carry a low-confidence " +
      "flag.",
    verify: [
      "User's current CAPI status from user_integrations.metadata",
      "Latest Meta guidance on CAPI deduplication",
    ],
  },
  {
    date: "2024-2025",
    topic: "Learning phase math (50 events / 7 days)",
    summary:
      "Meta's documented learning-phase exit threshold remains 50 conversion " +
      "events per ad set per 7 days. Below this, optimization is 'Learning " +
      "Limited' and delivery underperforms. Meta has not relaxed this " +
      "threshold despite Andromeda's other changes.",
    implication:
      "Min daily budget = (target_cpa × 50) / 7. Always run check_learning_viability " +
      "before recommending a budget. When the budget can't hit 50 events, be " +
      "honest with the user and either recommend a higher budget or a different " +
      "optimization event (PURCHASE → ADD_TO_CART → VIEW_CONTENT cascade).",
    verify: [
      "Whether Meta has changed the threshold for any objective",
    ],
  },
  {
    date: "2024",
    topic: "Creative refresh cadence",
    summary:
      "Top-performing Meta creatives fatigue in 2-4 weeks under sustained " +
      "spend. CTR drops 30-50% from peak; CPM rises as relevance score falls. " +
      "Andromeda's creative diversity rewards refresh; static accounts decay " +
      "faster.",
    implication:
      "Plan creative refresh into the campaign from day one. 14-day testing " +
      "window with 3-5 creatives, refresh winners with variations every 2-3 " +
      "weeks. Don't recommend single-creative campaigns unless budget is below " +
      "$10/day.",
    verify: [
      "Latest fatigue-curve data for the specific format (video vs image vs Reel)",
    ],
  },
];

/**
 * Get the Meta updates knowledge block for system-prompt injection.
 * Always inject when the agent is discussing Meta-current behavior.
 */
export function getMetaUpdatesBlock() {
  const entries = UPDATES_FEED
    .map((u) => {
      const verify = u.verify?.length
        ? `\n  Verify before staking on: ${u.verify.join("; ")}`
        : "";
      return `[${u.date}] ${u.topic}\n  ${u.summary}\n  Implication: ${u.implication}${verify}`;
    })
    .join("\n\n");

  return `META PLATFORM CURRENT-STATE FEED (curated, ${PLAYBOOK_META.lastReviewed}):

${entries}

USAGE: Treat these as priors when making Meta-strategy recommendations. For
any specific claim (lift percentages, availability flags, recent algorithm
shifts), call web_search with recency_months ≤ 6 and prefer Meta-official
sources before stating as fact. When citing a commercial source (vendor or
agency), name the bias before using their data.`;
}

export const META_UPDATES_TOPICS = UPDATES_FEED.map((u) => u.topic);
