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

import { getPlanLeadDestination, getPlanLeadFormId } from "@/lib/ads/plan/planAccessors";

export function checkLeadForm({ planData }) {
  const objective = planData?.objective || planData?.campaign?.objective;
  const isLeads = objective === "OUTCOME_LEADS" || objective === "LEADS";

  // Not an Instant Form leads plan → this gate doesn't apply.
  if (!isLeads || getPlanLeadDestination(planData) !== "INSTANT_FORM") {
    return {
      id: "lead_form",
      ok: true,
      severity: "soft",
      title: "Lead form — not required",
      detail: "",
      cta: null,
    };
  }

  const formId = getPlanLeadFormId(planData);
  if (formId) {
    return {
      id: "lead_form",
      ok: true,
      severity: "hard",
      title: "Lead form ready",
      detail: `"${planData.lead_form_name || "Your Instant Form"}" is attached and will collect leads inside the ad.`,
      cta: null,
      meta: { current: { id: formId, name: planData.lead_form_name || null } },
    };
  }

  return {
    id: "lead_form",
    ok: false,
    severity: "hard",
    title: "Finish your lead form",
    detail: "This campaign collects leads with a Meta Instant Form. Add your privacy policy in the form on the Creatives tab — Meta requires one before the ad can run.",
    cta: { label: "Go to form", href: null },
    meta: { needs_completion: true, go_to: "creative" },
  };
}
