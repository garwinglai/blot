/**
 * Compose minimal `prefilled` payload for `proposePlanDocument` from the
 * strategist's working_draft + context_snapshot + sacState.
 *
 * Why this exists: `proposePlanDocument` reads `prefilled.special_ad_categories`
 * and `prefilled.constraint_regime` directly into plan_data — those are the
 * fields Meta enforces against at campaign push. Without a `prefilled` payload,
 * the strategist's plan emits with `special_ad_categories: []` and `constraint_regime: null`,
 * so even a correctly answered sub_niche card would never apply Meta's SAC rules.
 *
 * Scope (v1 — minimal correctness):
 *   - Wire SAC fields end-to-end so regulated industries push correctly
 *   - Stamp `source_inputs_snapshot` for traceability
 *   - Leave plan_version null → proposePlanDocument runs v4 path, which is
 *     currently strategist's emit path. Full v5 prefill (audiences, ad_sets,
 *     hypothesis composition) is deferred to a follow-up sprint
 *
 * Anything not listed here gets default null/empty in proposePlanDocument's
 * v4 fallback — the strategist's existing emit behavior is preserved.
 */

import { resolveSac } from "./sacResolver";

/**
 * @param {{
 *   workingDraft: Object,
 *   contextSnapshot: Object,
 *   brandKit?: Object,
 *   businessProfile?: Object,
 * }} args
 * @returns {Object} prefilled payload (or minimal shape when SAC doesn't apply)
 */
export function composePrefilledFromWorkingDraft({ workingDraft, contextSnapshot, brandKit, businessProfile }) {
  const ui = workingDraft?.user_inputs || {};
  const cs = contextSnapshot || {};
  const businessName = cs.business?.name || brandKit?.business_name || null;
  const industryLabel = cs.business?.industry || brandKit?.industry || null;
  const businessModel = cs.business?.business_model || brandKit?.business_model || null;
  const aovCents = cs.business?.aov_cents ?? brandKit?.aov_cents ?? null;
  const marginPct = cs.business?.margin_pct ?? brandKit?.profit_margin_percent ?? null;

  // Recompute SAC every emit. Don't trust a stashed value because the user
  // may have changed their sub_niche pick between turns.
  const sac = resolveSac(industryLabel, ui.sub_niche_choice);

  const sourceInputsSnapshot = {
    industry: industryLabel,
    sub_niche: ui.sub_niche_choice || null,
    business_model: businessModel,
    aov_cents: aovCents,
    margin_percent: marginPct,
    pixel_id: ui.pixel_id_choice || cs.meta?.pixel_id || null,
    snapshotted_at: new Date().toISOString(),
  };

  // LLM-articulated plan + decision context (when strategist refactor produced
  // them). proposePlanDocument prefers proposed_plan over buildCampaignStructure
  // so push.js sees the LLM's delivery_type, advantage_audience flag, and
  // excluded_custom_audiences — without this rewire, the LLM-written plan would
  // be silently overwritten by the deterministic structure builder.
  const bd = workingDraft?.blot_decisions || {};
  const proposedPlan = bd.proposed_plan || null;
  const decisionContext = bd.decision_context || null;
  const proposedPlanMeta = bd.proposed_plan_meta || null;

  return {
    // plan_version intentionally NOT set to "5.0" — see header rationale.
    // proposePlanDocument's isV5 check stays false, v4 path runs.
    plan_version: null,
    built_at: new Date().toISOString(),

    // ── SAC enforcement (the load-bearing fields) ──
    constraint_regime: sac.regime,
    special_ad_categories: sac.categories,

    // Source snapshot — written into plan_data for traceability and into
    // top-level v5 columns when isV5 is true (currently false; future-proof).
    source_inputs_snapshot: sourceInputsSnapshot,

    // Echo basic plan facts so the v4 path's `prefilled?.economics`,
    // `prefilled?.campaign`, etc. fallbacks have something to pick up. Most
    // are null in v1 — proposePlanDocument tolerates null and falls back to
    // its own defaults / LLM-supplied args.
    business_model: businessModel,
    business_name: businessName,

    // LLM strategist outputs. proposePlanDocument reads these to override the
    // deterministic structure builder when present, so the persisted plan_data
    // carries delivery_type / advantage_audience / excluded_custom_audiences /
    // optimization_event from the LLM articulator's structured output.
    proposed_plan: proposedPlan,
    decision_context: decisionContext,
    proposed_plan_meta: proposedPlanMeta,
  };
}
