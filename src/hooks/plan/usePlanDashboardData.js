import { useMemo } from "react";
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { toDailyCents } from "@/lib/utils/budget";
import { planRevenuePerOrderCents } from "@/lib/ads/business/planRevenue";
import { buildV4ViewModel, buildV5ViewModel, isV4Plan, isV5Plan } from "./planViewModel";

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
 * For v5 plans (plan_version === "5.0"), additionally returns `isV5` + `v5`
 * carrying the native v5 surfaces (hypothesis, test_structure,
 * audienceAdSets, branchPoints, ownership, restraint, sourceInputsSnapshot,
 * playbookVersions). v5 plans also carry the v4 fragment additively per
 * master doc Section 3, so `dashboard.v4` stays populated for backward-
 * compat readers (header, schedule line, audience names) until those
 * surfaces are migrated to v5 fields too.
 *
 * @param {object} pd - plan_data from campaign_plans
 * @param {object} brandKit - from useBrandKit()
 */
export function usePlanDashboardData(pd, brandKit) {
  return useMemo(() => {
    if (!pd) return null;

    const v4 = buildV4ViewModel(pd);
    const isV4 = isV4Plan(pd);
    const v5 = buildV5ViewModel(pd);
    const isV5 = isV5Plan(pd);

    // For v4 plans the campaign block is the source of truth; legacy
    // budget_cents / schedule still coexist but may be sourced from a
    // pre-Phase-4 fallback path. Prefer v4 numbers when available.
    const durationDays = v4?.durationDays ?? pd.schedule?.duration_days ?? 14;
    const dailyCents = v4?.dailyCents ?? toDailyCents(pd.budget_cents, pd.budget_period, durationDays);
    const totalSpendCents = (v4?.totalSpendCents ?? dailyCents * durationDays) || 0;
    const marginPercent = v4?.economics.marginPercent || pd.margin_percent || brandKit?.profit_margin_percent || brandKit?.business?.profit_margin_percent || null;
    const aovCents = v4?.economics.aovCents || brandKit?.aov_cents || brandKit?.business?.aov_cents_override || brandKit?.business?.aov_cents_computed || null;

    // Targets (prefer v4 economics, then legacy success_metrics, then recompute).
    // The recompute keys on per-order revenue (unit price by default), not the
    // true basket AOV — planRevenuePerOrderCents, falling back to the display aov.
    const revenuePerOrderCents = planRevenuePerOrderCents(pd) ?? aovCents;
    const targetRoas = pd.success_metrics?.target_roas || (marginPercent ? calculateBreakEvenROAS(marginPercent) : null);
    const targetCpaCents = v4?.economics.targetCpaCents || pd.success_metrics?.target_cpa_cents || (revenuePerOrderCents && marginPercent ? calculateBreakEvenCPA(revenuePerOrderCents, marginPercent) : null);

    // Funnel projections from benchmarks. Priority:
    //   1. pd.resolved_metrics — past-blended numbers Blot actually used for
    //      predictions + viability + the intake budget simulator. This is the
    //      "what we expect for THIS user" view.
    //   2. pd.resolved_benchmarks — cascade-resolved industry baseline (no
    //      past blend). Used as fallback when resolved_metrics is missing
    //      (plan was created before metric persistence was wired, etc.).
    //   3. Legacy synchronous industry lookup — last-ditch fallback for the
    //      oldest plans.
    // Without this priority, the brief funnel showed industry-only numbers
    // while the same plan's predictions section used past-blended numbers —
    // two surfaces of the same plan disagreeing on expected conversions.
    const industry = brandKit?.industry || brandKit?.business?.industry || null;
    const blendedSource = pd.resolved_metrics
      ? {
          cpmCents: pd.resolved_metrics.cpmCents ?? null,
          ctrPct: pd.resolved_metrics.ctrPct ?? null,
          cvrPct: pd.resolved_metrics.cvrPct ?? null,
        }
      : null;
    const benchmarks = unifyBenchmarks(blendedSource || pd.resolved_benchmarks, industry);
    let funnel = null;
    if (benchmarks?.cpmCents && benchmarks.ctrPct != null && benchmarks.cvrPct != null && totalSpendCents > 0) {
      const impressions = Math.round((totalSpendCents / benchmarks.cpmCents) * 1000);
      const clicks = Math.round(impressions * (benchmarks.ctrPct / 100));
      const conversions = Math.round(clicks * (benchmarks.cvrPct / 100));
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
      isV5,
      v5,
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

/**
 * Unify the cascade-resolved shape (camelCase, single CPM) with the legacy
 * pooled-industry shape (snake_case, low/high CPM range). Returns a single
 * normalized view consumers can read without branching on source.
 */
function unifyBenchmarks(resolved, industry) {
  // Surface CPM low/high alongside the midpoint so the plan brief can render
  // the same variance band the intake slider shows. When the cascade-resolved
  // layer provides a single midpoint, scale the legacy band proportionally to
  // keep the spread shape — same logic as overlayBench in computeBudgetImpact.
  const legacy = lookupIndustryBenchmarks(industry);
  const legacyLow = legacy?.cpm_low_cents ?? null;
  const legacyHigh = legacy?.cpm_high_cents ?? null;

  if (resolved) {
    let cpmLowCents = null;
    let cpmHighCents = null;
    if (resolved.cpmCents != null && legacyLow && legacyHigh && legacyLow > 0) {
      const legacyMid = (legacyLow + legacyHigh) / 2;
      const scale = legacyMid > 0 ? resolved.cpmCents / legacyMid : 1;
      cpmLowCents = Math.round(legacyLow * scale);
      cpmHighCents = Math.round(legacyHigh * scale);
    }
    return {
      cpmCents: resolved.cpmCents ?? null,
      cpmLowCents,
      cpmHighCents,
      ctrPct: resolved.ctrPct != null ? Number(resolved.ctrPct) : null,
      cvrPct: resolved.cvrPct != null ? Number(resolved.cvrPct) : null,
      cpaCents: resolved.cpaCents ?? null,
      cpcCents: resolved.cpcCents ?? null,
      cplCents: resolved.cplCents ?? null,
      cppCents: resolved.cppCents ?? null,
      roas: resolved.roas != null ? Number(resolved.roas) : null,
      source: resolved.source || "industry_external",
      confidence: resolved.confidence || "moderate",
      campaignCount: resolved.campaignCount ?? null,
    };
  }
  if (!legacy) return null;
  const cpmCents =
    legacyLow != null && legacyHigh != null
      ? Math.round((legacyLow + legacyHigh) / 2)
      : null;
  return {
    cpmCents,
    cpmLowCents: legacyLow,
    cpmHighCents: legacyHigh,
    ctrPct: legacy.ctr_pct ?? null,
    cvrPct: legacy.conversion_rate_pct ?? null,
    cpaCents: legacy.cpa_cents ?? null,
    cpcCents: null,
    cplCents: null,
    cppCents: null,
    roas: legacy.avg_roas ?? null,
    source: "industry_external",
    confidence: "moderate",
    campaignCount: null,
  };
}
