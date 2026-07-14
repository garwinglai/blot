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
 * The form isn't created on Meta until push — the plan just holds the SPEC. So
 * "ready" means the campaign-default spec has a valid privacy-policy URL (the one
 * thing Meta refuses a form without). Push turns that spec into the real form.
 *
 * Severity:
 *   - not an Instant Form leads plan → soft (filtered out of the UI)
 *   - form spec complete (valid privacy URL) → hard, ok:true
 *   - Instant Form but spec unfinished → hard, ok:false ("Go to form" → creative tab)
 *
 * Gate schema (shared): { id, ok, severity, title, detail, cta, meta? }
 */

import { getPlanLeadDestination, getPlanLeadFormSpec } from "@/lib/ads/plan/planAccessors";
import { getAdSets, getAdSetDestination } from "@/lib/ads/plan/adSetAccessors";
import { normalizePrivacyUrl } from "@/lib/ads/leadForm/normalizePrivacyUrl";

/** A form spec is launch-ready once Meta's one hard requirement — a valid
 * privacy-policy URL — is present. Everything else has a sensible default. */
function specReady(spec) {
  if (!spec) return false;
  const { url } = normalizePrivacyUrl(spec.privacyPolicyUrl);
  return !!url;
}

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

  // Every Instant Form ad set needs a launch-ready spec. The form is created at
  // push from the campaign-default spec, so the gate rides on that spec being
  // complete (valid privacy URL). Ready → all form ad sets are covered.
  const ready = specReady(getPlanLeadFormSpec(planData));
  if (ready) {
    const one = formAdSets.length === 1;
    return {
      id: "lead_form",
      ok: true,
      severity: "hard",
      title: "Lead form ready",
      detail: one
        ? "Your Instant Form is set up and will collect leads inside the ad. Meta creates it when you launch."
        : `${formAdSets.length} ad sets collect leads with an Instant Form. Meta creates the forms when you launch.`,
      cta: null,
      meta: { spec_ready: true },
    };
  }

  const many = formAdSets.length > 1;
  return {
    id: "lead_form",
    ok: false,
    severity: "hard",
    title: many ? "Finish your lead forms" : "Finish your lead form",
    detail: many
      ? "Your ad sets collect leads with an Instant Form. Add your privacy policy in the form on the Creatives tab — Meta requires one before the ads can run."
      : "This campaign collects leads with a Meta Instant Form. Add your privacy policy in the form on the Creatives tab — Meta requires one before the ad can run.",
    cta: { label: "Go to form", href: null },
    meta: { needs_completion: true, go_to: "creative" },
  };
}
