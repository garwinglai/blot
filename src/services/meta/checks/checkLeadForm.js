/**
 * Pre-launch gate: Instant Form completed for THIS plan.
 *
 * Only relevant for a LEADS plan running the Instant Form (in-ad) destination.
 * Meta MANDATES a privacy-policy URL to create a lead form, so we don't
 * prefill one at build — the form is created when the user supplies the URL
 * here, in the launch review. Until then this is a hard, blocking gate so the
 * launch button stays disabled.
 *
 * Severity:
 *   - not an Instant Form leads plan → soft (filtered out of the UI)
 *   - form attached (lead_form_id pinned) → hard, ok:true
 *   - Instant Form but no form yet → hard, ok:false (complete-form CTA)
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
    title: "Complete your lead form",
    detail: "This campaign collects leads with a Meta Instant Form. Add your privacy policy URL to finish the form — Meta requires one before it can run.",
    cta: { label: "Complete form", href: null },
    meta: { needs_completion: true },
  };
}
