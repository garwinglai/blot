/**
 * Pure helpers for PlanningPill.
 *
 * Field keys + fill predicates mirror the server-side schema in
 * src/lib/ai/agents/blot/stateHelpers/fields.js. The pill cannot import
 * from that module directly (component bundle vs server bundle), so the
 * predicates are duplicated here with matching logic. Keep ORDER AND
 * predicates in sync with INTAKE_FIELDS (required entries only):
 *
 *   - product_id_choice           !!ui.product_id_choice
 *   - product_pricing (virtual)   !!ui.aov_acked_for_product?.[product_id_choice]
 *   - sub_niche_choice (virtual,  !!ui.sub_niche_choice — surfaces ONLY when
 *     conditional)                the user's industry requires SAC
 *                                 disambiguation (industry has a `subNiche`
 *                                 definition in playbooks/industriesMeta.js)
 *   - budget_intent.confirmed_at  !!ui.budget_intent?.confirmed_at
 *
 * Audience (customer_list_choice) + Geo (geo_intent) are NOT checklist rows —
 * they're non-blocking defaults surfaced as soft nudges.
 *
 * Two virtual entries don't correspond to server-side REQUIRED_FIELDS keys:
 *   1. product_pricing — server-side virtual gate (see nextIntakeCard in
 *      blot/stateHelpers/nextRequiredField.js). Write target is the products
 *      table, not user_inputs; the pill watches the aov_acked_for_product
 *      timestamp the pricing card writes to user_inputs on submit.
 *   2. sub_niche_choice — industry-conditional, surfaced by the LLM via
 *      tools/requestIntakeCard.js when sacResolver flags requires_sub_niche.
 *      The pill row appears only when the user's industry requires it
 *      (Finance, Legal, Mobile Apps, Automotive, Real Estate, Nonprofit).
 *      Skipped for everyone else so the checklist stays minimal.
 */

import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import { effectiveLeadValueCents } from "@/lib/ai/agents/strategist/campaignMode";

const BUDGET_FIELD = {
  key: "budget_intent",
  label: "Budget",
  isFilled: (ui) => !!ui?.budget_intent?.confirmed_at,
};

const BASE_FIELDS = [
  { key: "product_id_choice", label: "Product", isFilled: (ui) => !!ui?.product_id_choice },
  {
    key: "product_pricing",
    label: "Product economics",
    // Acked only counts when it matches the currently-chosen product —
    // switching products invalidates the prior ack.
    isFilled: (ui) =>
      !!ui?.product_id_choice && !!ui?.aov_acked_for_product?.[ui.product_id_choice],
  },
  // Audience + Geo dropped from the checklist — they're non-blocking defaults
  // (cold prospecting / US-national) surfaced as soft nudges, not hard gaps.
  BUDGET_FIELD,
];

// Lead-gen campaigns (no product) swap the two product rows for a single
// lead-economics row. Mirrors the server-side required-fields branch keyed on
// user_inputs.campaign_mode. Filled when lead value (deal × close, or direct)
// AND margin are known — the inputs the cost-per-lead target needs.
const LEAD_GEN_BASE_FIELDS = [
  {
    key: "lead_value",
    label: "Lead value",
    isFilled: (ui) =>
      effectiveLeadValueCents({ user_inputs: ui }) != null && ui?.margin_override_pct != null,
  },
  BUDGET_FIELD,
];

const isLeadGen = (ui) => ui?.campaign_mode === "lead_gen";

const SUB_NICHE_FIELD = {
  key: "sub_niche_choice",
  label: "Sub-niche",
  isFilled: (ui) => !!ui?.sub_niche_choice,
};

// Insert sub_niche before budget — sub-niche affects SAC which affects
// benchmarks which feed the budget projection, so it must close before budget.
// (Anchored on product_pricing now that geo/audience are no longer pill rows.)
const SUB_NICHE_INSERT_AFTER = "product_pricing";

/**
 * Industries that need a sub-niche follow-up to resolve Meta's Special Ad
 * Category. Returns true only when industry catalog declares a `subNiche`
 * tree — everyone else (e.g. Fashion, Beauty, Food, Pets) gets the
 * 5-row pill and skips this gate entirely.
 */
function industryRequiresSubNiche(industryLabel) {
  if (!industryLabel) return false;
  const industry = getIndustryByLabel(industryLabel);
  return !!industry?.subNiche;
}

/**
 * Build the field list for this pill render. Stable export so tests can
 * assert the order regardless of industry.
 */
export function buildPillFields(industryLabel = null, inputs = null) {
  const leadGen = isLeadGen(inputs);
  const base = leadGen ? LEAD_GEN_BASE_FIELDS : BASE_FIELDS;
  if (!industryRequiresSubNiche(industryLabel)) return base;
  // Insert the sub-niche row after the economics step (product_pricing in
  // product mode, lead_value in lead-gen mode) — sub-niche feeds SAC which
  // feeds benchmarks which feed the budget projection, so it closes before budget.
  const insertAfter = leadGen ? "lead_value" : SUB_NICHE_INSERT_AFTER;
  const out = [];
  for (const f of base) {
    out.push(f);
    if (f.key === insertAfter) out.push(SUB_NICHE_FIELD);
  }
  return out;
}

// Backwards-compat: the non-conditional base schema (Product, Product
// economics, Budget). New callers should use buildPillFields() so the
// conditional sub_niche row is honored.
export const REQUIRED_FIELDS = BASE_FIELDS;

// Backwards-compat shape — kept so PlanningPill.jsx can iterate as
// [key, label] tuples (unused outside this module).
export const REQUIRED_FIELD_LABELS = REQUIRED_FIELDS.map((f) => [f.key, f.label]);

export function isFilled(value) {
  // Kept as a simple helper for any caller still using the legacy generic
  // existence check. Per-field checks now live in REQUIRED_FIELDS[].isFilled.
  if (value == null || value === "") return false;
  if (Array.isArray(value) && value.length === 0) return false;
  if (typeof value === "object" && Object.keys(value).length === 0) return false;
  return true;
}

/**
 * @param {Object} workingDraft
 * @param {Object} [options]
 * @param {string|null} [options.industryLabel] — business_profiles.industry
 *   label (e.g. "Real Estate"). Drives the conditional sub_niche row.
 */
export function computePillState(workingDraft, options = {}) {
  if (!workingDraft) return null;
  const inputs = workingDraft.user_inputs || {};
  const schema = buildPillFields(options.industryLabel || null, inputs);
  const fields = schema.map((f) => ({
    key: f.key,
    label: f.label,
    filled: f.isFilled(inputs),
  }));
  const filled = fields.filter((f) => f.filled).length;
  return {
    title: workingDraft.title || "Untitled plan",
    filled,
    total: schema.length,
    isComplete: filled === schema.length,
    fields,
  };
}
