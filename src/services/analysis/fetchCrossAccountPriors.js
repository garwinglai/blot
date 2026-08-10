/*
 * Read cross-account priors for a context, widening the match until there are
 * enough campaigns to say anything.
 *
 * Tightest match first (same industry, objective and budget band), then drop the
 * budget band, then the industry. Objective is never dropped — a Sales prior
 * tells a Leads campaign nothing, and pooling them would invent a number that
 * describes no campaign that ever ran.
 */
import { buildCrossAccountPriors, MIN_SAMPLE } from "@/lib/knowledge/crossAccountPriors";

const SELECT =
  "spend_cents, impressions, clicks, result_count, roas, days_with_data, winning_angles, losing_angles";

export async function fetchCrossAccountPriors(adminClient, { objective, industry, budgetBand } = {}) {
  if (!adminClient || !objective) return null;

  const attempts = [
    { industry, daily_budget_band: budgetBand, match: "industry_and_budget" },
    { industry, match: "industry" },
    { match: "objective_only" },
  ];

  for (const { match, ...filters } of attempts) {
    let query = adminClient.from("campaign_knowledge").select(SELECT).eq("objective", objective);
    for (const [col, val] of Object.entries(filters)) {
      if (val) query = query.eq(col, val);
    }

    const { data, error } = await query.limit(200);
    if (error) {
      console.error("[campaign_knowledge] read failed:", error.message);
      return null;
    }

    const priors = buildCrossAccountPriors(data || []);
    if (priors) return { ...priors, match };
  }

  return null;
}

export { MIN_SAMPLE };
