import { useMemo } from "react";
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";

/** Convert budget to daily cents based on cadence. */
function toDailyCents(cents, period, durationDays) {
  if (!cents) return 0;
  if (period === "weekly") return Math.round(cents / 7);
  if (period === "monthly") return Math.round(cents / 30);
  if (period === "total") return Math.round(cents / (durationDays || 14));
  return cents; // daily
}

/** Parse "7 days" from threshold string, fallback 7. */
function parseDays(threshold) {
  const m = threshold?.match(/(\d+)\s*days?/i);
  return m ? parseInt(m[1]) : 7;
}

/**
 * Centralizes all deterministic dashboard computations.
 * @param {object} pd - plan_data from campaign_plans
 * @param {object} brandKit - from useBrandKit()
 */
export function usePlanDashboardData(pd, brandKit) {
  return useMemo(() => {
    if (!pd) return null;

    const durationDays = pd.schedule?.duration_days || 14;
    const dailyCents = toDailyCents(pd.budget_cents, pd.budget_period, durationDays);
    const totalSpendCents = dailyCents * durationDays;
    const marginPercent = pd.margin_percent || brandKit?.profit_margin_percent || brandKit?.business?.profit_margin_percent || null;
    const aovCents = brandKit?.aov_cents || brandKit?.business?.aov_cents_override || brandKit?.business?.aov_cents_computed || null;

    // Targets (prefer pre-computed, recompute as fallback)
    const targetRoas = pd.success_metrics?.target_roas || (marginPercent ? calculateBreakEvenROAS(marginPercent) : null);
    const targetCpaCents = pd.success_metrics?.target_cpa_cents || (aovCents && marginPercent ? calculateBreakEvenCPA(aovCents, marginPercent) : null);

    // Funnel projections from industry benchmarks
    const industry = brandKit?.industry_category || brandKit?.business?.industry_category || null;
    const benchmarks = lookupIndustryBenchmarks(industry);
    let funnel = null;
    if (benchmarks && totalSpendCents > 0) {
      const avgCpm = (benchmarks.cpm_low_cents + benchmarks.cpm_high_cents) / 2;
      const impressions = Math.round((totalSpendCents / avgCpm) * 1000);
      const clicks = Math.round(impressions * (benchmarks.ctr_pct / 100));
      const conversions = Math.round(clicks * (benchmarks.conversion_rate_pct / 100));
      const revenueDollars = aovCents ? Math.round(conversions * (aovCents / 100)) : null;
      funnel = {
        spendDollars: Math.round(totalSpendCents / 100),
        impressions,
        clicks,
        conversions,
        revenueDollars,
      };
    }

    // Safety rules with max exposure
    const safetyRules = (pd.decision_framework || []).map((rule) => {
      const days = parseDays(rule.threshold);
      return { ...rule, maxExposureCents: dailyCents * days, days };
    });

    // "Why this plan" explanations
    const viability = pd.viability || {};
    const eventName = pd.objective === "OUTCOME_SALES" ? "sale" : pd.objective === "OUTCOME_LEADS" ? "lead" : "click";
    const cpaDollars = viability.effectiveCpaCents ? Math.round(viability.effectiveCpaCents / 100) : null;
    const dailyDollars = Math.round(dailyCents / 100);

    return {
      dailyCents, totalSpendCents, durationDays,
      dailyBudgetDisplay: pd.budget_display || `$${dailyDollars}/day`,
      targetRoas, targetCpaCents, marginPercent, aovCents,
      industry, benchmarks, funnel,
      safetyRules: safetyRules.length > 0 ? safetyRules : null,
      eventName, cpaDollars, dailyDollars,
      weeklyConversions: viability.projectedWeeklyConversions || null,
    };
  }, [pd, brandKit]);
}
