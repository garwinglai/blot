/**
 * Compute soft warnings from working_draft + context_snapshot. Wraps existing
 * deterministic guardrails into a single function returning SoftWarning[].
 *
 * Each warning has:
 *   { severity: "info" | "warn" | "critical",
 *     source: guardrail name (e.g. "learningPhaseViability", "checkCpaSanity"),
 *     message: plain-language statement (LLM articulates further on chat),
 *     citation: Meta doc / playbook reference,
 *     recommendation: the next action,
 *     computed_at: ISO timestamp }
 *
 * Returns empty array when working_draft doesn't yet have enough state
 * (proposed_plan + target_cpa + budget all required for any check to run).
 *
 * Pure function — no I/O. Called by runStrategist after the LLM turn when
 * finalDraft has the required fields populated.
 */

import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";

/**
 * @param {Object} args
 * @param {Object} args.draft — working_draft
 * @param {Object} args.contextSnapshot
 * @param {string} [args.objective] — defaults to OUTCOME_SALES
 * @returns {Array<Object>} SoftWarning[]
 */
export function computeSoftWarnings({ draft, contextSnapshot, objective = "OUTCOME_SALES" } = {}) {
  if (!draft) return [];
  const ui = draft.user_inputs || {};
  const bd = draft.blot_decisions || {};
  const cs = contextSnapshot || {};
  const computedAt = new Date().toISOString();

  // ── Always-on profitability warning ────────────────────────────────────
  // Fires the moment we have AOV + margin + a projected CPA, regardless of
  // whether budget / target_cpa / proposed_plan are set. The warning rides
  // alongside the budget recommendation — Blot does not hard-stop the user
  // (see feedback_no_hard_blocks). The strategist surfaces this in chat
  // text so the user can decide whether to push through or close the gap.
  // Reads from blot_decisions.budget_recommendation, populated each turn
  // by computeBudgetRecommendation.
  const warnings = [];
  const rec = bd.budget_recommendation || null;
  if (rec && rec.profitable === false && rec.projected_cpa_cents && rec.break_even_cpa_cents) {
    const lossPerSaleCents = rec.projected_cpa_cents - rec.break_even_cpa_cents;
    warnings.push({
      severity: "critical",
      source: "profitability_check",
      message: `Projected CPA $${(rec.projected_cpa_cents / 100).toFixed(0)} exceeds break-even $${(rec.break_even_cpa_cents / 100).toFixed(0)}. Plan loses ~$${(lossPerSaleCents / 100).toFixed(0)} per sale at projected rates.`,
      citation: `Break-even = AOV $${(rec.aov_cents / 100).toFixed(0)} × margin ${rec.margin_pct}%. Projected CPA from ${rec.projected_source}.`,
      recommendation: "Consider raising AOV (bundle, upsell, cross-sell), raising margin, or picking a higher-margin product. Surfaced alongside the budget recommendation — user has the call.",
      computed_at: computedAt,
    });
  }

  const dailyBudgetCents = ui.budget_intent?.amount_cents;
  const targetCpaCents = bd.target_cpa_cents;
  const proposedPlan = bd.proposed_plan || null;
  // Total ad sets across every campaign in the plan. Falls back to legacy
  // bd.ad_set_count for plans persisted before the strategist refactor (so
  // mid-flight campaigns don't lose checks during the rollout).
  const adSetCount = proposedPlan?.campaigns?.reduce(
    (acc, c) => acc + (c.ad_sets?.length || 0),
    0,
  ) || bd.ad_set_count || 1;

  // Skip the deeper checks when proposed_plan/target_cpa/budget aren't set
  // yet — those require the full plan shape. Profitability warning above
  // already fired if applicable.
  if (!dailyBudgetCents || !targetCpaCents || !proposedPlan) {
    console.log("[strategist:warnings] skipped deeper checks — insufficient state");
    console.dir({
      has_budget: !!dailyBudgetCents, has_target_cpa: !!targetCpaCents, has_proposed_plan: !!proposedPlan,
      profitability_warnings: warnings.length,
    }, { depth: null, colors: true });
    return warnings;
  }

  const industry = cs.business?.industry || null;

  // ── Learning-phase viability ───────────────────────────────────────────
  try {
    const viability = learningPhaseViabilityCheck({
      dailyBudgetCents,
      targetCpaCents,
      adSetCount,
      metaObjective: objective,
      industryCategory: industry,
    });
    if (viability?.warning && viability.learningPhaseRisk !== "healthy") {
      warnings.push({
        severity: viability.learningPhaseRisk === "limited" ? "critical" : "warn",
        source: "learningPhaseViability",
        message: viability.warning,
        citation: "Meta: Learning phase requires ~50 events per ad set per 7 days",
        recommendation: viability.recommendedBudgetCents
          ? `Increase daily budget to at least $${Math.round(viability.recommendedBudgetCents / 100)}/day to clear the learning floor.`
          : viability.recommendedObjective
            ? `Consider switching objective: ${viability.recommendedObjective}`
            : null,
        computed_at: computedAt,
        details: {
          projected_weekly_conversions: viability.projectedWeeklyConversions ?? null,
          effective_cpa_cents: viability.effectiveCpaCents ?? null,
        },
      });
    }
  } catch (err) {
    console.warn("[strategist/computeSoftWarnings] learningPhaseViability threw:", err.message);
  }

  // ── CPA over break-even ────────────────────────────────────────────────
  // Quick deterministic check: if calibrated_metrics has a blended CPA, compare
  // it to break-even computed from AOV + margin. Surfaces when projected CPA
  // would erode the contribution buffer.
  try {
    const aovCents = ui.aov_override_cents ?? cs.business?.aov_cents;
    const marginPct = ui.margin_override_pct ?? cs.business?.margin_pct;
    const projectedCpaCents = cs.meta?.calibrated_metrics?.cpa_blended_cents;
    if (aovCents > 0 && marginPct > 0 && projectedCpaCents > 0) {
      const breakEven = calculateBreakEvenCPA(aovCents, marginPct);
      if (projectedCpaCents > breakEven) {
        const overagePct = ((projectedCpaCents - breakEven) / breakEven) * 100;
        warnings.push({
          severity: overagePct > 25 ? "critical" : "warn",
          source: "checkCpaSanity",
          message: `Projected CPA from your past data ($${(projectedCpaCents / 100).toFixed(2)}) is ${overagePct.toFixed(0)}% above break-even ($${(breakEven / 100).toFixed(2)}). Each acquisition would lose money at this CPA.`,
          citation: "Break-even = AOV × margin (no contribution buffer)",
          recommendation: "Tighten target CPA, lift AOV via bundles, or accept that learning-phase CPA may settle higher than long-run CPA.",
          computed_at: computedAt,
          details: {
            projected_cpa_cents: projectedCpaCents,
            break_even_cents: breakEven,
            overage_pct: Math.round(overagePct),
          },
        });
      }
    }
  } catch (err) {
    console.warn("[strategist/computeSoftWarnings] cpa check threw:", err.message);
  }

  // ── Lookalike viability (audience signal sanity) ───────────────────────
  // Heuristic: any ad_set in the proposed_plan plays a retention role AND
  // the customer list match count is low → surface the audience-quality
  // risk. Replaces the BROAD_PLUS_RETENTION archetype check.
  const hasRetentionAdSet = (proposedPlan.campaigns || []).some((c) =>
    (c.ad_sets || []).some((a) => a.audience_role === "retention"),
  );
  try {
    if (hasRetentionAdSet && ui.customer_list_choice) {
      const audience = (cs.meta?.audiences || []).find((a) => a.id === ui.customer_list_choice);
      if (audience && audience.row_count > 0 && audience.meta_match_count != null) {
        const matchRate = audience.meta_match_count / audience.row_count;
        if (matchRate < 0.40 && audience.meta_match_count > 0) {
          warnings.push({
            severity: "warn",
            source: "audienceStrategy",
            message: `Customer list "${audience.name}" has a ${(matchRate * 100).toFixed(0)}% Meta match rate — below the typical 40-60% range. Retention ad set quality will suffer.`,
            citation: "Meta: Custom audience match rate (typical 40-60%)",
            recommendation: "Re-upload a fresher list, or accept that retention performance will be soft.",
            computed_at: computedAt,
            details: {
              audience_id: audience.id,
              row_count: audience.row_count,
              match_count: audience.meta_match_count,
              match_rate: Number(matchRate.toFixed(3)),
            },
          });
        }
      }
    }
  } catch (err) {
    console.warn("[strategist/computeSoftWarnings] audience check threw:", err.message);
  }

  console.log("[strategist:warnings]");
  console.dir({
    count: warnings.length,
    sources: warnings.map((w) => `${w.source}/${w.severity}`),
  }, { depth: null, colors: true });
  return warnings;
}
