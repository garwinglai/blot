/**
 * Shared inferred-plan generation pipeline.
 *
 * Called by:
 *   - POST /api/campaigns/[id]/analyze — first-time generation (Path B)
 *   - POST /api/campaigns/[id]/refresh-analysis — auto-heal when an existing
 *     plan_data was produced by a stale generator (e.g. before the cents-fix
 *     in v3). Without this self-heal, users are stuck with bad numbers in
 *     plan_data.observed forever — Reanalyze only refreshes synthesis,
 *     not the underlying plan.
 *
 * Does NOT touch overview_synthesis. The caller is responsible for that
 * (refresh-analysis runs synthesis after this returns; analyze defers
 * synthesis to the next cron pre-warm or user-triggered refresh).
 */

import { fetchFreshCampaignData } from "@/services/analysis/fetchFreshData";
import { getCampaign } from "@/services/meta/campaigns";
import { generateInferredPlan } from "@/services/analysis/generateInferredPlan";
import { resolveBenchmarks, deriveGeoRegion } from "@/lib/ads/business/resolveBenchmarks";
import { getBusinessEconomics } from "@/lib/db/businessEconomics";

export const CURRENT_INFERRED_GENERATOR_VERSION = "meta_inferred_generator_v3_cents_fix";

/**
 * @param {object} args
 * @param {object} args.supabase — user-scoped client
 * @param {string} args.userId
 * @param {string} args.metaCampaignId
 * @returns {Promise<{ planData: object } | null>} null when no Meta integration
 *   can read the campaign; throws on hard generation errors so callers can
 *   surface them as 5xx.
 */
export async function runInferredPlanGeneration({ supabase, userId, metaCampaignId }) {
  const { data: integrations } = await supabase
    .from("user_integrations")
    .select("access_token, ad_account_id")
    .eq("user_id", userId)
    .eq("platform", "meta")
    .eq("is_active", true);

  if (!integrations?.length) return null;

  // Resolve which Meta token owns this campaign by trying each in turn.
  let campaign = null;
  let accessToken = null;
  for (const int of integrations) {
    try {
      const c = await getCampaign(int.access_token, metaCampaignId, { datePreset: "maximum" });
      if (c) {
        campaign = c;
        accessToken = int.access_token;
        break;
      }
    } catch {
      // Token doesn't own this campaign — try the next one.
    }
  }
  if (!campaign || !accessToken) {
    throw new Error("Could not load campaign from any connected Meta account");
  }

  const [freshData, profile, economics] = await Promise.all([
    fetchFreshCampaignData(accessToken, metaCampaignId),
    supabase
      .from("business_profiles")
      .select("industry")
      .eq("user_id", userId)
      .maybeSingle()
      .then((r) => r.data || null),
    getBusinessEconomics(supabase, userId),
  ]);

  // Merge identity (industry) + economics (aov, margin) into the brandKit shape
  // generateInferredPlan expects, preserving the in-memory field names.
  const brandKit = profile || economics ? {
    industry: profile?.industry || null,
    aov_cents: economics?.aov_cents || null,
    aov_cents_override: economics?.aov_cents_override || null,
    profit_margin_percent: economics?.profit_margin_percent || null,
  } : null;

  let benchmarks = null;
  try {
    benchmarks = await resolveBenchmarks({
      supabase,
      adPlatform: "meta",
      industry: brandKit?.industry || null,
      aovCents: brandKit?.aov_cents_override || brandKit?.aov_cents || null,
      dailyBudgetCents: campaign.dailyBudget || null,
      objective: (campaign.objective || "OUTCOME_SALES").replace("OUTCOME_", ""),
      geoRegion: deriveGeoRegion(null),
    });
  } catch (err) {
    console.warn("[runInferredPlanGeneration] benchmark resolution failed:", err.message);
  }

  const planData = generateInferredPlan({
    campaign,
    freshData,
    brandKit,
    benchmarks,
  });

  return { planData };
}
