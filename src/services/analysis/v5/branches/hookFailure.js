/**
 * v5 Phase F — Branch 4: hook_failure (tracer-bullet branch).
 *
 * Master §10: "hook_failure — impression → hook stage drop-off"
 * Trigger (deterministic): video creative funnel state at the hook stage
 *   shows severity ∈ {warn, critical} (observed below band lower bound)
 *   AND impressions ≥ Hook-rate ±10% CI floor (300 imp per master §6).
 *
 * Recommended fix levers (deterministic mapping per master §10/§15):
 *   - creative_rotation (Meta-safe-zone, proactive)
 *   - add_creative_to_existing_adset (Meta-safe-zone, proactive)
 * NOT included (proactive-unsafe per actionTypeTable):
 *   - audience_edit, budget_change_over_20pct, etc. — surface only via
 *     conflict cards if a higher-level branch raises them.
 *
 * LLM judgment surface (master §16 site #4): hookFailureLlm — root-cause
 * hypothesis + 3 hook variants. Lazy-loaded by the orchestrator on first
 * surface, not by this branch (branch stays pure).
 *
 * Suppression-aware: branches do NOT individually check suppression. The
 * analyzer drops findings where stage ∈ recentActions[*].suppress_findings_on
 * before persistence. This branch trusts that gate.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10, §15, §16, §22 (tracer-bullet) | confidence: HIGH.
 */

import { findStableId } from "../findStableId";
import { getActionTypeRow } from "@/lib/ads/business/actionTypeTable";

export const branchId = "hook_failure";

// Source: master §6 binomial CI floor for hook_rate at ±10% | confidence: HIGH
const MIN_IMPRESSIONS_FOR_TRIGGER = 300;

// Source: master §10 — fix lever mapping for hook_failure | confidence: HIGH
const FIX_LEVERS = ["creative_rotation", "add_creative_to_existing_adset"];

function nextEvalHoursFromCadence() {
  const row = getActionTypeRow("creative_rotation");
  if (!row || !row.reEvaluateAtDays.length) return 72;
  return row.reEvaluateAtDays[0] * 24;
}

/**
 * @param {object} args
 * @param {object} args.plan          - campaign_plans row
 * @param {object} args.observed      - { aggregates, rates, perAd[], delivery }
 * @param {Array}  args.funnelStates  - campaign_funnel_states from computeFunnelStates
 * @returns {object|null} branchResult or null when not triggered
 */
export function evaluate({ plan, observed, funnelStates } = {}) {
  if (!plan || !observed || !Array.isArray(funnelStates)) return null;

  const hook = funnelStates.find((s) => s.stage === "hook");
  if (!hook) return null;
  if (hook.state === "insufficient_signal") return null; // unmeasured stages don't fire (master §5)
  if (!["warn", "critical"].includes(hook.severity)) return null;

  const impressions = Number(observed?.aggregates?.impressions || 0);
  if (impressions < MIN_IMPRESSIONS_FOR_TRIGGER) return null;

  // Identify contributing video ads (creative_type=video AND below-band hook rate)
  const contributingAds = (observed.perAd || [])
    .filter((ad) => (ad.creative_type || ad.creativeType) === "video")
    .filter((ad) => {
      const adHookRate = ad.hook_rate_pct ?? null;
      return adHookRate != null && hook.expected_band?.low_pct != null
        && adHookRate < hook.expected_band.low_pct;
    })
    .map((ad) => ad.ad_id || ad.id)
    .filter(Boolean);

  const stableId = findStableId({
    planId: plan.id,
    branchId,
    affectedTarget: "stage:hook",
    planVersion: plan.version || 1,
  });

  return {
    branch_id: branchId,
    stable_id: stableId,
    fired_at: new Date().toISOString(),
    trigger_rule: `hook_rate ${hook.observed_pct}% below band low ${hook.expected_band?.low_pct}% with ${impressions} impressions`,
    affected_stage: "hook",
    severity: hook.severity, // "warn" | "critical"
    confidence: hook.confidence || "moderate",
    rule_confidence_at_fire: hook.confidence || "moderate",
    finding: {
      title: "Hook stage below expected band",
      summary: `Video ads are losing viewers in the first 3 seconds at a higher rate than your benchmark range.`,
      contributing_ads: contributingAds,
      observed_pct: hook.observed_pct,
      expected_band: hook.expected_band,
      source: hook.source,
    },
    recommendations: FIX_LEVERS.map((actionType) => ({
      action_type: actionType,
      target_stage: "hook",
      reasoning: actionType === "creative_rotation"
        ? "Replace underperforming video creative — fresh hooks tend to recover the stage without resetting Meta's learning."
        : "Add new video variants alongside existing ads — broadens the creative pool without pausing what's working.",
    })),
    next_evaluation_in_hours: nextEvalHoursFromCadence(),
    resolution_state: "open",
    signal_data: {
      impressions,
      contributing_ad_count: contributingAds.length,
    },
  };
}
