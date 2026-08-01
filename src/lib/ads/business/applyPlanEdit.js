/**
 * applyPlanEdit — bridge between PlanEditApprovalCard's flat changes array and the
 * existing PATCH /api/plans/[id] route used by usePlan().updatePlan().
 *
 * Responsibilities (pure, no side effects):
 *  1. Convert flat [{ field: "schedule.duration_days", new_value: 21 }] into a
 *     nested updates object the PATCH route can deep-merge.
 *  2. Translate the semantic fields (region, optimization_event, aov_cents,
 *     test_angles/test_ads, objective) into the SAME structural plan_data writes
 *     the manual brief editors produce — so chat edits and manual edits are
 *     byte-identical. These need the current plan_data to fan out across ad-set
 *     trees, so callers pass `planData`.
 *  3. Compute the right `regenerate` flags based on which fields changed, so the
 *     rationale ledger and viability stay fresh after the edit.
 *  4. When the user picked their own value over Blot's recommendation, build a
 *     user_overrides[] entry to record the preference signal for future-Blot.
 */

import {
  buildRegionUpdate,
  buildOptimizationEventUpdate,
  buildObjectiveUpdate,
  buildAovUpdate,
  buildMarginUpdate,
  buildTestStructureUpdate,
  buildBudgetLevelUpdate,
  buildBidStrategyUpdate,
  buildDestinationUpdate,
  deepMergePlanData,
} from "@/lib/ads/plan/planEditTransforms";
import {
  buildAddAdSet,
  buildSetAdSetCount,
  buildAdSetOptimizationEventUpdate,
  buildAdSetBudgetUpdate,
  buildAdSetAudienceUpdate,
  buildAdSetInterestsUpdate,
  buildAdSetGeoUpdate,
  buildAdSetDestinationUpdate,
  buildAdSetPlacementsUpdate,
  buildAdSetLanguagesUpdate,
  buildAdSetAttributionUpdate,
  buildAdSetDaypartingUpdate,
  buildAdSetCustomAudiencesUpdate,
  buildAdSetNameUpdate,
} from "@/lib/ads/plan/adSetEditTransforms";

// Per-ad-set fields: routed by ad_set_index to the matching transform. new_value
// shapes are documented in propose_plan_edit's schema.
const PER_AD_SET_TRANSFORMS = {
  adset_optimization_event: (pd, i, v) => buildAdSetOptimizationEventUpdate(pd, i, v),
  adset_budget: (pd, i, v) => buildAdSetBudgetUpdate(pd, i, v),
  adset_audience: (pd, i, v) => buildAdSetAudienceUpdate(pd, i, v || {}),
  adset_interests: (pd, i, v) => buildAdSetInterestsUpdate(pd, i, v || []),
  adset_geo: (pd, i, v) => buildAdSetGeoUpdate(pd, i, v),
  adset_destination: (pd, i, v) => buildAdSetDestinationUpdate(pd, i, v?.location || v, v?.landing_url || null),
  adset_placements: (pd, i, v) => buildAdSetPlacementsUpdate(pd, i, v || {}),
  adset_languages: (pd, i, v) => buildAdSetLanguagesUpdate(pd, i, v || []),
  adset_attribution: (pd, i, v) => buildAdSetAttributionUpdate(pd, i, v),
  adset_dayparting: (pd, i, v) => buildAdSetDaypartingUpdate(pd, i, v),
  adset_custom_audiences: (pd, i, v) => buildAdSetCustomAudiencesUpdate(pd, i, v || {}),
  adset_name: (pd, i, v) => buildAdSetNameUpdate(pd, i, v),
};

const REGEN_RULES = {
  budget_cents: ["budget", "decision_whys", "learning_phase", "structure"],
  budget_period: ["budget", "decision_whys", "learning_phase"],
  "schedule.duration_days": ["budget", "decision_whys", "learning_phase"],
  objective: ["goal", "budget", "decision_whys", "learning_phase", "structure"],
  // audience.type triggers structure regen so switching from "mixed" to "cold"
  // actually removes the retention ad set (and re-fires viability/budget math
  // against the new ad set count). Without "structure" the field changed but
  // the retention ad set stayed, leaving viability stuck on the old shape.
  "audience.type": ["decision_whys", "learning_phase", "structure"],
  "audience.description": ["decision_whys"],
  "creative_direction.angles": ["decision_whys"],
  "creative_direction.tone": [],
  "creative_direction.key_messages": [],
  "success_metrics.target_roas": ["budget", "decision_whys"],
  "success_metrics.target_cpa_cents": ["budget", "decision_whys"],
  "success_metrics.kpis": [],
  margin_percent: ["budget", "decision_whys"],
  product_focus: [],
  campaign_name: [],
  hypothesis: [],
  rationale: [],
  // Semantic fields (parity with the brief editors). Region / optimization /
  // testing match the manual editors, which pass NO budget/goal regenerate —
  // critical for optimization_event, since a "budget"/"goal" regen recomputes
  // and would clobber the user's explicit event choice.
  price_cents: ["decision_whys"],
  aov_cents: ["decision_whys"],
  region: ["decision_whys"],
  optimization_event: ["decision_whys"],
  test_angles: ["decision_whys"],
  test_ads: ["decision_whys"],
  // Adding an ad set changes the campaign's shape — re-split budget, re-check
  // learning-phase viability, and refresh the rationale ledger + structure.
  add_ad_set: ["budget", "structure", "learning_phase", "decision_whys"],
  // Reducing the ad-set count (a re-strategize follow-on) EXPLICITLY authors the
  // ad-set array — re-split budget + re-check viability, but never "structure"
  // (that would rebuild the sets from scratch and undo the removal). Stripped
  // from the whole batch below alongside add_ad_set.
  set_ad_set_count: ["budget", "learning_phase", "decision_whys"],
  // CBO vs ABO — where the budget lives. Refresh the rationale ledger; no
  // structure rebuild (the ad sets stay, only the budget level moves).
  budget_control: ["decision_whys"],
  // Campaign-level mechanics — refresh the rationale ledger.
  bid_strategy: ["decision_whys"],
  lead_conversion_location: ["decision_whys"],
  spend_cap_cents: ["decision_whys"],
};

// Per-ad-set edits refresh the rationale ledger only (no structure rebuild).
const PER_AD_SET_REGEN = ["decision_whys"];

// Fields that don't map to a flat plan_data path — they translate to a
// structural partial (fan-out across ad-sets, nested economics) computed
// against the current plan_data.
const SEMANTIC_FIELDS = new Set([
  "region",
  "optimization_event",
  "objective",
  "aov_cents",
  "test_angles",
  "test_ads",
  "add_ad_set",
  "set_ad_set_count",
  "budget_control",
  "margin_percent",
  "bid_strategy",
  "lead_conversion_location",
]);

// Translate one semantic field into its plan_data partial, given the plan as it
// stands AFTER prior changes in the same batch (so multi-field edits compose —
// e.g. "leads in Canada" fans optimization over ad-sets that already carry the
// new geo).
function semanticPartial(field, value, mergedPlan) {
  switch (field) {
    case "region":
      return buildRegionUpdate(mergedPlan, value);
    case "optimization_event":
      return buildOptimizationEventUpdate(mergedPlan, value);
    case "objective":
      return buildObjectiveUpdate(mergedPlan, value);
    case "aov_cents":
      return buildAovUpdate(value);
    case "test_angles":
      return buildTestStructureUpdate(mergedPlan, { angles: value });
    case "test_ads":
      return buildTestStructureUpdate(mergedPlan, { ads: value });
    case "add_ad_set":
      // Structural: append a new ad set (re-splitting budget) against the plan
      // as it stands after prior changes in this batch, so a bundled budget
      // bump is already in place when the split is computed.
      return buildAddAdSet(mergedPlan, value && typeof value === "object" ? value : {});
    case "set_ad_set_count":
      // Structural: reduce to `value` ad sets (drops the retention set, re-splits
      // budget). A re-strategize follow-on when a smaller budget no longer
      // justifies a second set. Reduction-only (buildSetAdSetCount no-ops growth).
      return buildSetAdSetCount(mergedPlan, value);
    case "budget_control":
      // CBO/ABO — where the budget lives. Accept the media-buyer terms (CBO/ABO)
      // and map to the plan_data budget_level (campaign/adset).
      return buildBudgetLevelUpdate(mergedPlan, String(value).toUpperCase() === "ABO" ? "adset" : "campaign");
    case "margin_percent":
      // Mirror margin to every persistence path the break-even cascade reads.
      return buildMarginUpdate(value);
    case "bid_strategy":
      // Campaign-level bid strategy (CBO). value is a strategy string.
      return buildBidStrategyUpdate(mergedPlan, value);
    case "lead_conversion_location":
      // LEADS destination: WEBSITE (website lead form) vs INSTANT_FORM (in-ad).
      return buildDestinationUpdate(mergedPlan, value);
    default:
      return {};
  }
}

/**
 * Build the PATCH payload from a list of changes.
 *
 * @param {Object} args
 * @param {Array<{field: string, new_value: any, user_reason?: string}>} args.changes - Card's changes array
 * @param {Object} [args.evaluation] - The evaluator output (used to detect overrides)
 * @param {boolean} [args.useBlotVersion] - True if user clicked "Apply Blot's version"
 * @param {Object} [args.planData] - Current plan_data, required to fan out semantic fields
 * @returns {{ updates: Object, regenerate: string[] }}
 */
export function buildPlanEditPayload({ changes, evaluation, useBlotVersion = false, planData = null }) {
  let updates = {};
  const regenerateSet = new Set();

  // Convert changes to a nested updates object. Flat fields set directly;
  // semantic fields translate to structural partials against the plan as it
  // stands after prior changes in this batch, then deep-merge so fan-out edits
  // compose instead of clobbering each other's ad-set arrays.
  for (const c of changes) {
    const perAdSet = c.ad_set_index != null && PER_AD_SET_TRANSFORMS[c.field];
    if (perAdSet) {
      // Per-ad-set edit: route by index to the matching transform against the
      // plan as it stands after prior changes in this batch.
      const mergedPlan = deepMergePlanData(planData || {}, updates);
      const partial = PER_AD_SET_TRANSFORMS[c.field](mergedPlan, c.ad_set_index, c.new_value);
      updates = deepMergePlanData(updates, partial);
      PER_AD_SET_REGEN.forEach((flag) => regenerateSet.add(flag));
    } else if (SEMANTIC_FIELDS.has(c.field)) {
      const mergedPlan = deepMergePlanData(planData || {}, updates);
      const partial = semanticPartial(c.field, c.new_value, mergedPlan);
      updates = deepMergePlanData(updates, partial);
      (REGEN_RULES[c.field] || []).forEach((flag) => regenerateSet.add(flag));
    } else {
      setNested(updates, c.field, c.new_value);
      (REGEN_RULES[c.field] || []).forEach((flag) => regenerateSet.add(flag));
    }
  }

  // Adding an ad set EXPLICITLY authors the ad-set array (buildAddAdSet appended
  // the new set). The PATCH route's "structure" regen rebuilds ad_sets from
  // scratch via buildCampaignStructure, which would DISCARD that appended set.
  // A bundled budget_cents change requests "structure" on its own, so stripping
  // it only from add_ad_set's own rules isn't enough — drop it for the whole
  // batch whenever an add_ad_set is present. Budget/viability still refresh via
  // the "budget" + "learning_phase" flags, which read the ad sets, never rebuild.
  // add_ad_set and set_ad_set_count both EXPLICITLY author the ad-set array; a
  // "structure" regen (from their own rules or a bundled budget_cents change)
  // would rebuild the sets from scratch and discard that authored shape. Drop it
  // for the whole batch — budget/viability still refresh via their own flags.
  if (changes.some((c) => c.field === "add_ad_set" || c.field === "set_ad_set_count")) {
    regenerateSet.delete("structure");
  }

  // Build the user_overrides entries to APPEND server-side. The PATCH route
  // reads the existing array and appends atomically — never compute the merged
  // array client-side, because two rapid edits would both read a stale SWR
  // snapshot and the second would overwrite the first's append.
  if (!useBlotVersion && evaluation?.recommendation?.changes) {
    const overridesToAppend = [];
    for (const c of changes) {
      const subst = evaluation.recommendation.changes.find(
        (rc) => rc.field === c.field && rc.isBlotSubstitution
      );
      // Record an override ONLY when the applied value still differs from Blot's.
      // The card now lets the user adopt Blot's number per row; when they do,
      // c.new_value equals subst.value and it's not an override signal.
      if (subst && String(subst.value) !== String(c.new_value)) {
        overridesToAppend.push({
          timestamp: new Date().toISOString(),
          field: c.field,
          blot_recommended: subst.value,
          user_chose: c.new_value,
          user_reason: c.user_reason || null,
        });
      }
    }
    if (overridesToAppend.length > 0) {
      updates._user_overrides_append = overridesToAppend;
    }
  }

  return {
    updates,
    regenerate: Array.from(regenerateSet),
  };
}

function setNested(obj, path, value) {
  const keys = path.split(".");
  const lastKey = keys.pop();
  let cursor = obj;
  for (const k of keys) {
    if (cursor[k] == null || typeof cursor[k] !== "object") cursor[k] = {};
    cursor = cursor[k];
  }
  cursor[lastKey] = value;
  return obj;
}
