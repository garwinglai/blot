import { useMemo } from "react";
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { toDailyCents } from "@/lib/utils/budget";
import { buildV4ViewModel, isV4Plan } from "./planViewModel";

/** Parse "7 days" from threshold string, fallback 7. */
function parseDays(threshold) {
  const m = threshold?.match(/(\d+)\s*days?/i);
  return m ? parseInt(m[1]) : 7;
}

/**
 * Centralizes all deterministic dashboard computations.
 *
 * Returns the legacy view-model (existing UI relies on this) plus, when the
 * plan is v4.0, an `isV4` flag and a `v4` sub-object built from the Phase 4
 * shape (campaign / ad_sets_v4 / economics / cohort / audit / product). The
 * Phase 5 redesigned components consume `dashboard.v4`; legacy components
 * continue to read the flat fields below.
 *
 * @param {object} pd - plan_data from campaign_plans
 * @param {object} brandKit - from useBrandKit()
 */
export function usePlanDashboardData(pd, brandKit) {
  return useMemo(() => {
    if (!pd) return null;

    const v4 = buildV4ViewModel(pd);
    const isV4 = isV4Plan(pd);

    // For v4 plans the campaign block is the source of truth; legacy
    // budget_cents / schedule still coexist but may be sourced from a
    // pre-Phase-4 fallback path. Prefer v4 numbers when available.
    const durationDays = v4?.durationDays ?? pd.schedule?.duration_days ?? 14;
    const dailyCents = v4?.dailyCents ?? toDailyCents(pd.budget_cents, pd.budget_period, durationDays);
    const totalSpendCents = (v4?.totalSpendCents ?? dailyCents * durationDays) || 0;
    const marginPercent = v4?.economics.marginPercent || pd.margin_percent || brandKit?.profit_margin_percent || brandKit?.business?.profit_margin_percent || null;
    const aovCents = v4?.economics.aovCents || brandKit?.aov_cents || brandKit?.business?.aov_cents_override || brandKit?.business?.aov_cents_computed || null;

    // Targets (prefer v4 economics, then legacy success_metrics, then recompute).
    const targetRoas = pd.success_metrics?.target_roas || (marginPercent ? calculateBreakEvenROAS(marginPercent) : null);
    const targetCpaCents = v4?.economics.targetCpaCents || pd.success_metrics?.target_cpa_cents || (aovCents && marginPercent ? calculateBreakEvenCPA(aovCents, marginPercent) : null);

    // Funnel projections from industry benchmarks
    const industry = brandKit?.industry || brandKit?.business?.industry || null;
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
    // Map both v4 enums (OUTCOME_SALES / OUTCOME_LEADS / OUTCOME_APP_PROMOTION)
    // and legacy labels (SALES / LEADS / TRAFFIC) to the user-facing event noun.
    const eventName = resolveEventName(pd.objective, v4?.objective);
    const cpaDollars = viability.effectiveCpaCents ? Math.round(viability.effectiveCpaCents / 100) : null;
    const dailyDollars = dailyCents ? Math.round(dailyCents / 100) : 0;
    const weeklyConversions = v4?.economics.projectedWeeklyConversions ?? viability.projectedWeeklyConversions ?? null;

    return {
      isV4,
      v4,
      dailyCents, totalSpendCents, durationDays,
      dailyBudgetDisplay: pd.budget_display || `$${dailyDollars}/day`,
      targetRoas, targetCpaCents, marginPercent, aovCents,
      industry, benchmarks, funnel,
      safetyRules: safetyRules.length > 0 ? safetyRules : null,
      eventName, cpaDollars, dailyDollars,
      weeklyConversions,
    };
  }, [pd, brandKit]);
}

function resolveEventName(legacyObjective, v4Objective) {
  if (v4Objective === "OUTCOME_SALES" || legacyObjective === "SALES") return "sale";
  if (v4Objective === "OUTCOME_LEADS" || legacyObjective === "LEADS") return "lead";
  if (v4Objective === "OUTCOME_APP_PROMOTION") return "install";
  return "click";
}
