/**
 * restrategizeDiff — pure helpers for the edit-path rethink (no I/O).
 *
 * Three jobs:
 *   1. hasStrategicEdit — did the edit touch a field whose change can ripple into
 *      structure (ad-set count, ad count, event)? Cosmetic edits (rename, tracking)
 *      never re-strategize. This is the Slice-1 seed of EDIT_TRIGGERS_RESTRATEGY.
 *   2. syncDraftFromPlan — align the original working_draft's economic user_inputs
 *      to the plan AS EDITED, so the strategist re-reasons under the new constraint.
 *   3. diffStrategyAgainstPlan — compare the strategist's fresh call against the
 *      plan the user currently has, returning reasoned { field, from, to, reason }.
 */

import { getAdSetsFromPlan } from "@/lib/ads/draft";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { pickCurrentCountry } from "@/lib/ads/plan/planEditTransforms";
import { AD_SET_LEDGER_FIELDS } from "./editLedger";

function getNested(obj, path) {
  return path.split(".").reduce((cur, key) => cur?.[key], obj);
}

// The high/medium-impact fields whose edit warrants re-reasoning. Cosmetic fields
// (campaign_name, tracking, identity, placements, creative copy) are absent on
// purpose — editing them never re-strategizes.
const STRATEGIC_FIELDS = [
  "budget_cents",
  "daily_budget_cents",
  "budget_period",
  "schedule.duration_days",
  "objective",
  "margin_percent",
  "aov_cents",
  "audience.type",
  // Campaign mechanics that change the strategy, not just cosmetics: CBO vs ABO,
  // the lead destination (website form vs in-ad form), and the spend cap.
  "budget_level",
  "lead_conversion_location",
  "spend_cap_cents",
  // The size of the creative test. The budget→ad-count math sets it, so a
  // manual add/remove on the Ads page needs re-checking against the budget.
  "test_structure.ad_count",
];

/** Bid strategy lives at campaign level (CBO) or flat — read through either. */
function bidStrategyOf(plan) {
  return plan?.campaigns?.[0]?.bid_strategy ?? plan?.bid_strategy ?? null;
}

/**
 * The deterministic (degraded, cohort:null) structure recompute should NOT
 * silently rebuild the ad sets — the rethink surfaces those changes as
 * suggestions instead. The ONE exception is an objective change:
 * `buildObjectiveUpdate` only rewrites the objective field, so without a rebuild
 * the ad sets keep the old objective's event/shape and the plan can't push. So
 * skip the degraded rebuild for every strategic edit EXCEPT an objective change.
 * @returns {boolean} true → skip the deterministic structure recompute
 */
export function shouldSkipDegradedStructureRegen(before, after) {
  const objectiveChanged = (before?.objective || null) !== (after?.objective || null);
  return !objectiveChanged;
}

/** True when the edit changed a field that can ripple into strategy. */
export function hasStrategicEdit(before, after) {
  if (!before || !after) return false;
  const fieldChanged = STRATEGIC_FIELDS.some(
    (f) => JSON.stringify(getNested(before, f)) !== JSON.stringify(getNested(after, f)),
  );
  // region is semantic (fanned across ad-sets), not a flat path — compare resolved.
  const geoChanged = pickCurrentCountry(before) !== pickCurrentCountry(after);
  // bid strategy is campaign-level (CBO) or flat — compare through either shape.
  const bidChanged = bidStrategyOf(before) !== bidStrategyOf(after);
  // Per-ad-set strategic fields (targeting, budget, event, ...) — any change in a
  // set present in both plans counts.
  const beforeSets = getAdSetsFromPlan(before);
  const afterSets = getAdSetsFromPlan(after);
  const n = Math.min(beforeSets.length, afterSets.length);
  let adSetChanged = false;
  for (let i = 0; i < n && !adSetChanged; i++) {
    adSetChanged = AD_SET_LEDGER_FIELDS.some((f) => f.read(beforeSets[i]) !== f.read(afterSets[i]));
  }
  return fieldChanged || geoChanged || bidChanged || adSetChanged;
}

/**
 * Return a clone of `draft` with its economic user_inputs synced to `planData`
 * (as edited). Changes-array-independent: works for manual and chat edits alike.
 */
export function syncDraftFromPlan(draft, planData) {
  const next = structuredClone(draft || {});
  const ui = (next.user_inputs = next.user_inputs || {});
  ui.budget_intent = ui.budget_intent || {};
  // budget_intent.amount_cents is the amount FOR THE PERIOD: the daily amount for
  // a daily budget, the lifetime total for a lifetime budget. plan_data stores
  // daily_budget_cents (daily) and budget_cents (its lifetime mirror = daily ×
  // days), so pick the right one or the strategist gets an inflated budget.
  if (planData.budget_period != null) ui.budget_intent.period = planData.budget_period;
  const isDaily = (planData.budget_period || "daily") === "daily";
  const periodAmount = isDaily
    ? planData.daily_budget_cents ?? planData.budget_cents
    : planData.budget_cents ?? planData.daily_budget_cents;
  if (periodAmount != null) ui.budget_intent.amount_cents = periodAmount;
  if (planData.schedule?.duration_days != null) ui.budget_intent.duration_days = planData.schedule.duration_days;
  if (planData.margin_percent != null) ui.margin_override_pct = planData.margin_percent;
  if (planData.aov_cents != null) ui.aov_override_cents = planData.aov_cents;
  if (planData.objective) ui.objective_preference = String(planData.objective).replace("OUTCOME_", "");
  const country = pickCurrentCountry(planData);
  if (country) ui.geo_intent = { ...(ui.geo_intent || {}), country };
  return next;
}

/**
 * Reconstruct a minimal strategist working_draft from plan_data, for plans whose
 * conversation has no saved working_draft (older plans, or drafts cleared after
 * creation). Provides only the user_inputs that `syncDraftFromPlan` does NOT
 * already overlay (it fills budget / margin / aov / objective / geo) — the
 * committed product, identity, ad count and landing page. Enough for
 * buildAdaptiveStrategistInput to assemble a builderInput from plan_data alone.
 */
export function reconstructWorkingDraftFromPlan(planData) {
  const pd = planData || {};
  return {
    user_inputs: {
      product_id_choice: pd.product_focus?.product_id || null,
      pixel_id_choice: pd.pixel_id || null,
      page_id_choice: pd.page_id || null,
      customer_list_choice: pd.audience?.customer_list_audience_id || null,
      agreed_ad_count: getAdAndAngleCounts(pd).adCount || null,
      landing_page_url: pd.product_focus?.landing_page_url || pd.landing_page_url || null,
      budget_intent: {},
    },
  };
}

function auditReason(structure, key) {
  return structure?.audit?.entries?.find((e) => e.key === key)?.explanation || null;
}

/**
 * Diff the strategist's fresh recommendation against the plan the user currently
 * has. `structure` is buildSalesPlan's { ad_sets, audit }; `choice` is the
 * StrategyChoiceSchema pick; `planData` is the pre-edit plan (the "from" side).
 * @returns {Array<{ field, from, to, reason }>}
 */
export function diffStrategyAgainstPlan({ choice, structure, planData }) {
  const suggestions = [];
  const bet = choice?.bet || null;
  const curSets = getAdSetsFromPlan(planData) || [];
  const recSets = structure?.ad_sets || [];

  if (recSets.length && recSets.length !== curSets.length) {
    suggestions.push({
      field: "ad_set_count",
      from: curSets.length,
      to: recSets.length,
      reason: auditReason(structure, "ad_set_count") || bet,
    });
  }

  const curAds = getAdAndAngleCounts(planData).adCount;
  const recAds = recSets.reduce((n, s) => n + (Number(s?.ads_per_ad_set) || 0), 0);
  if (recAds && curAds && recAds !== curAds) {
    suggestions.push({
      field: "ad_count",
      from: curAds,
      to: recAds,
      reason: auditReason(structure, "ads_per_ad_set") || bet,
    });
  }

  const curEvent = planData.optimization_event || curSets[0]?.optimization_event || null;
  const recEvent = recSets[0]?.optimization_event || choice?.conversion_event || null;
  if (recEvent && curEvent && recEvent !== curEvent) {
    suggestions.push({
      field: "optimization_event",
      from: curEvent,
      to: recEvent,
      reason: auditReason(structure, "optimization_event") || bet,
    });
  }

  return suggestions;
}

/**
 * Translate a rethink suggestion into the { field, new_value } change the card's
 * apply path (buildPlanEditPayload) understands, so the user can approve it with
 * their edit. Returns null when the follow-on isn't one-click-applyable:
 *   - ad_set_count GROWTH needs new ads (goes through the add_ad_set flow), so
 *     it stays advisory here.
 * @param {{ field, from, to }} s
 * @returns {{ field: string, new_value: any }|null}
 */
export function rethinkSuggestionToApply(s) {
  if (!s) return null;
  switch (s.field) {
    case "optimization_event":
      return { field: "optimization_event", new_value: s.to };
    case "ad_count":
      return { field: "test_ads", new_value: s.to };
    case "ad_set_count":
      return s.to < s.from ? { field: "set_ad_set_count", new_value: s.to } : null;
    default:
      return null;
  }
}
