/** Trimmed from the dogfood strategy of 2026-09-16 (Blot, leads, $50 a day). */
const ad = (angle, n, over = {}) => ({
  angle, hook: `Hook ${n}`, primary_text: `Primary ${n}`, headline: `Headline ${n}`, creative_source: "generate", asset_id: null, buyer_reason: `Reason ${n}`, ...over,
});

export const STRATEGY = {
  objective: "LEADS", objective_why: "Blot converts through a free-trial signup.", daily_budget_cents: 5000, budget_origin: "owner_stated",
  goal_cost_per_result_cents: 6170, goal_cost_basis: "account_delivery", goal_cost_why: "Your own ads got leads at about $62 each.",
  buyer: { who: "Founders who run their own Meta ads", does_today: "Runs ads by hand", believes: "AI can't run ads well", friction: "Handing budget to a bot", trigger: "A campaign spends and gets nothing" },
  test_plan: { question: "Which reason gets founders to start a trial?", compares: "angles", judged_on: "views_then_results" },
  offer: null,
  ads: [ad("Runs your whole campaign", 1), ad("Runs your whole campaign", 2), ad("Spent on ads, got nothing", 3), ad("Spent on ads, got nothing", 4)],
  structure_why: "Two angles, two ads each.",
  duration_days: 30, duration_why: "About a month brings in 24 leads.",
  geo: { scope: "national", cities: [], states: [], countries: [], radius_miles: null },
  lead_destination: "WEBSITE", bid_posture: "neutral",
  audience: { mode: "advantage_plus", interests: [], reason: "The pixel has 94 leads to learn from." },
  findings: [{ claim: "Your pixel recorded 94 leads in 28 days. Meta has signal to learn from.", source: "account" }],
  opening: "A leads campaign at $50 a day that tests which reason gets founders to start a trial.",
  tradeoffs: "A signup isn't a paying customer yet.",
  fix_before_launch: [{ problem: "Your page takes 4.4s to load on a phone", fix: "compress the hero images" }],
  still_open: [{ missing: "How long a subscriber stays", changes: "It sets the most a signup can cost.", send: "Reply with a rough number of months." }],
  watch_plan: [
    { stretch: "First 2-3 days", watch: "All 4 ads approved and spending $50 a day", triggers: [{ kind: "setup", condition: "An ad is rejected", action: "I'll tell you which ad and ask you to approve the fix." }] },
    { stretch: "First week", watch: "Click rate by angle", triggers: [{ kind: "data", condition: "if one angle's click rate is half the other's after 5,000 views each", action: "I'll ask you to approve moving its $25 a day to the other angle" }] },
  ],
};

export const MATH = {
  ad_count: 4, angle_count: 2, goal_cost_cents: 6170, weekly_results: 5.7, results_over_window: 24, clears_learning: false,
  learning_floor_daily_cents: 44500, views_per_side: 4888, results_per_side: 12, break_even_per_result_cents: null,
};

export const RESEARCH = {
  product_id: "p1",
  intake: { currency: "USD" },
  sections: {
    page: { url: "https://www.blot.dev/start" },
    account: { delivery: { cost_per_ad_attributed_result_cents: 6170, ad_attributed_results: 6, spend_display: "$370.18" } },
    economics: {
      options: [{
        objective: "LEADS",
        projected: {
          cents: 9412, range: { low: 6050, high: 15126 }, estimate_basis: "searched",
          sources: { cpm: [{ url: "https://www.superads.ai/a" }], cvr: [{ url: "https://aimers.io/b" }, { url: "https://superads.ai/c" }] },
        },
      }],
    },
  },
};

export const conversation = (strategy = STRATEGY) => ({
  metadata: {
    campaign_strategy: { version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy, math: MATH }] },
    campaign_research: RESEARCH,
  },
});
