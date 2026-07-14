/**
 * Pre-launch gate: Instant Form completed for THIS plan.
 *
 * Only relevant for a LEADS plan running the Instant Form (in-ad) destination.
 * Meta MANDATES a privacy-policy URL to create a lead form. The form is
 * configured in the creative tab's Destination editor (config + live preview),
 * NOT inline here — so when it's unfinished this gate is a POINTER: it blocks
 * launch and sends the user back to the form editor ("Go to form") rather than
 * asking for the URL in a review-tab modal.
 *
 * Severity:
 *   - not an Instant Form leads plan → soft (filtered out of the UI)
 *   - form attached (lead_form_id pinned) → hard, ok:true
 *   - Instant Form but no form yet → hard, ok:false ("Go to form" → creative tab)
 *
 * Gate schema (shared): { id, ok, severity, title, detail, cta, meta? }
 */

import { getPlanLeadDestination } from "@/lib/ads/plan/planAccessors";
import { getAdSets, getAdSetDestination, getAdSetLeadFormId } from "@/lib/ads/plan/adSetAccessors";

export function checkLeadForm({ planData }) {
  const objective = planData?.objective || planData?.campaign?.objective;
  const isLeads = objective === "OUTCOME_LEADS" || objective === "LEADS";

  // Which ad sets run an Instant Form? Destination is per-ad-set (falls back to
  // the plan default), so a mixed campaign can have some form ad sets and some
  // website ad sets — only the form ones need a form. When a plan has no ad-set
  // rows yet, fall back to the plan-level destination via a bare set.
  const adSets = getAdSets(planData);
  const formAdSets = !isLeads
    ? []
    : adSets.length
      ? adSets.filter((a) => getAdSetDestination(planData, a) === "INSTANT_FORM")
      : getPlanLeadDestination(planData) === "INSTANT_FORM"
        ? [{}]
        : [];

  // No Instant Form ad set → this gate doesn't apply.
  if (formAdSets.length === 0) {
    return {
      id: "lead_form",
      ok: true,
      severity: "soft",
      title: "Lead form — not required",
      detail: "",
      cta: null,
    };
  }

  // Every Instant Form ad set needs a form (its own, or the campaign form).
  const missing = formAdSets.filter((a) => !getAdSetLeadFormId(planData, a));
  if (missing.length === 0) {
    const one = formAdSets.length === 1;
    return {
      id: "lead_form",
      ok: true,
      severity: "hard",
      title: "Lead form ready",
      detail: one
        ? `"${planData.lead_form_name || "Your Instant Form"}" is attached and will collect leads inside the ad.`
        : `${formAdSets.length} ad sets have their Instant Form attached and will collect leads inside the ad.`,
      cta: null,
      meta: { current: { id: getAdSetLeadFormId(planData, formAdSets[0]), name: planData.lead_form_name || null } },
    };
  }

  const many = missing.length > 1;
  return {
    id: "lead_form",
    ok: false,
    severity: "hard",
    title: many ? "Finish your lead forms" : "Finish your lead form",
    detail: many
      ? `${missing.length} of your ad sets collect leads with an Instant Form and still need one. Add your privacy policy in each form on the Creatives tab — Meta requires one before the ads can run.`
      : "This campaign collects leads with a Meta Instant Form. Add your privacy policy in the form on the Creatives tab — Meta requires one before the ad can run.",
    cta: { label: "Go to form", href: null },
    meta: { needs_completion: true, go_to: "creative", missing_count: missing.length },
  };
}
