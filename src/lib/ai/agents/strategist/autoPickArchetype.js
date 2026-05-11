/**
 * Deterministic archetype + target_cpa auto-pick. Runs every gather turn
 * the moment HARD gaps clear AND archetype is still missing. Replaces the
 * previous flow that required the LLM to call select_archetype manually
 * (which it often forgot, leaving the phase stuck on `gather` with reason
 * `no_archetype` even though all required inputs were filled).
 *
 * This module owns the pipeline:
 *   1. Resolve effective AOV + margin via the canonical resolvers
 *   2. Compute target_cpa (AOV × margin × buffer) — single source of truth
 *   3. Marshal archetype-selector inputs (cohort, budget, pixel state)
 *   4. Call selectArchetype() — returns { archetype_name, reasoning, ... }
 *   5. Return a patch the caller merges into blot_decisions
 *
 * The LLM does NOT pick. The LLM still ARTICULATES the why on the review
 * card, drawing from blot_decisions.archetype_reasoning. Articulation ≠
 * decision; this lock has been part of the architecture since the plan
 * doc was first written.
 *
 * Returns null when AOV/margin/budget aren't yet resolvable (caller should
 * not patch blot_decisions; HARD gaps still apply).
 */

import { selectArchetype } from "@/playbooks/archetypes/selector";
import { effectiveAov, effectiveMargin, effectiveBudget } from "./resolvers";
import { computeTargetCpa } from "@/lib/ads/business/computeTargetCpa";
import { resolveSac, isSacActive } from "./sacResolver";

/**
 * @param {{ workingDraft: Object, contextSnapshot: Object }} args
 * @returns {Object | null} — patch for blot_decisions, or null if not ready
 */
export function autoPickArchetype({ workingDraft, contextSnapshot }) {
  const ui = workingDraft?.user_inputs || {};
  const cs = contextSnapshot || {};

  const aov = effectiveAov(workingDraft, contextSnapshot);
  const margin = effectiveMargin(workingDraft, contextSnapshot);
  const budget = effectiveBudget(workingDraft);
  if (aov.value == null || margin.value == null || budget.value == null) {
    return null;
  }

  const targetCpaCents = computeTargetCpa(aov.value, margin.value);
  if (!targetCpaCents || targetCpaCents <= 0) return null;

  const cohort = cs.business?.cohort || {};
  const audiences = cs.meta?.audiences || [];
  const customerListId = ui.customer_list_choice || null;
  const pickedAudience = customerListId
    ? audiences.find((a) => a.id === customerListId) || null
    : null;

  // Resolve SAC state — gates BROAD_PLUS_RETENTION (which depends on
  // lookalikes, blocked by Meta on SAC campaigns). Cheap to recompute here
  // even though runStrategist also computes it; idempotent + insulates from
  // ordering bugs.
  const sacState = workingDraft?.blot_decisions?.sac_state
    ?? resolveSac(cs.business?.industry || null, ui.sub_niche_choice || null);

  const inputs = {
    cohort_size: cohort.size ?? null,
    cohort_repeat_rate: cohort.repeat_rate ?? null,
    cohort_match_count: pickedAudience?.meta_match_count ?? null,
    daily_budget_cents: budget.value.amount_cents || 0,
    target_cpa_cents: targetCpaCents,
    duration_days: workingDraft?.user_inputs?.schedule_intent?.duration_days
      ?? workingDraft?.user_inputs?.budget_intent?.duration_days
      ?? null,
    launch_date: workingDraft?.user_inputs?.schedule_intent?.start_date
      ?? workingDraft?.user_inputs?.budget_intent?.start_date
      ?? null,
    has_meta_pixel: !!cs.meta?.pixel_id,
    pixel_purchase_events_28d: cs.meta?.pixel_event_volumes_28d?.purchase ?? null,
    sac_active: isSacActive(sacState),
  };

  const selection = selectArchetype(inputs);

  return {
    archetype: selection.archetype_name,
    archetype_reasoning: selection.reasoning,
    target_cpa_cents: targetCpaCents,
    target_cpa_source: aov.source === "user_override" || margin.source === "user_override"
      ? "user_override_aov_margin"
      : "brand_kit_aov_margin",
    decision_log: [
      ...(workingDraft?.blot_decisions?.decision_log || []),
      {
        key: "archetype",
        output: selection.archetype_name,
        inputs,
        reason_code: selection.reason_code || null,
        explanation: selection.reasoning,
        timestamp: new Date().toISOString(),
      },
      {
        key: "target_cpa",
        output: targetCpaCents,
        inputs: { aov_cents: aov.value, margin_pct: margin.value },
        reason_code: "aov_x_margin_x_buffer",
        explanation: `Target CPA = AOV $${(aov.value / 100).toFixed(2)} × margin ${margin.value}% × profit buffer.`,
        timestamp: new Date().toISOString(),
      },
    ],
  };
}
