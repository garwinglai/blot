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
 * "ready" means a valid privacy-policy URL is present (the one thing Meta refuses
 * a form without). Push turns each spec into a real form.
 *
 * PER-AD: the form attaches to the ad's creative, so it's configured per ad. When
 * the caller passes `creatives` (the cohort rows), this gate checks EACH ad's own
 * form (its spec, else the campaign default) and reports exactly which ads still
 * need a privacy policy — "2 of 3 forms need a privacy policy (Ad 2, Ad 3)".
 * Without creatives (e.g. before generation) it falls back to the campaign default.
 *
 * Severity:
 *   - not an Instant Form leads plan → soft (filtered out of the UI)
 *   - every form complete → hard, ok:true
 *   - any form unfinished → hard, ok:false ("Go to form" → creative tab)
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

/** Join ad labels naturally: "Ad 2", "Ad 2 and Ad 3", "Ad 2, Ad 3, and Ad 5". */
function joinAds(labels) {
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
}

export function checkLeadForm({ planData, creatives = null }) {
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

  const planSpec = getPlanLeadFormSpec(planData);
  const rows = Array.isArray(creatives) ? creatives : null;

  // ── Per-ad path: check EACH ad's own form (its spec, else the campaign default) ──
  // Every ad on a form campaign gets a form at push, so every ad needs a valid
  // privacy policy. Report exactly which ads are missing one.
  if (rows && rows.length) {
    const missing = rows
      .filter((c) => !specReady(c?.lead_form_spec || planSpec))
      .map((c) => `Ad ${(Number(c?.ad_index) || 0) + 1}`);

    if (missing.length === 0) {
      const one = rows.length === 1;
      return {
        id: "lead_form",
        ok: true,
        severity: "hard",
        title: "Lead form ready",
        detail: one
          ? "Your Instant Form is set up and will collect leads inside the ad. Meta creates it when you launch."
          : `All ${rows.length} ad forms are set up. Meta creates them when you launch.`,
        value: one ? "Set up" : `All ${rows.length} set up`,
        cta: null,
        meta: { spec_ready: true, forms_total: rows.length },
      };
    }

    const many = missing.length > 1;
    return {
      id: "lead_form",
      ok: false,
      severity: "hard",
      title: many ? "Finish your lead forms" : "Finish your lead form",
      detail: `${missing.length} of ${rows.length} ad forms still need a privacy policy (${joinAds(missing)}). Add it in each form on the Creatives tab — Meta requires one before the ad can run.`,
      cta: { label: "Go to form", href: null },
      meta: { needs_completion: true, go_to: "creative", missing_count: missing.length, missing_ads: missing, forms_total: rows.length },
    };
  }

  // ── Fallback (no creatives yet): ride on the campaign-default spec ──
  if (specReady(planSpec)) {
    return {
      id: "lead_form",
      ok: true,
      severity: "hard",
      title: "Lead form ready",
      detail: "Your Instant Form is set up and will collect leads inside the ad. Meta creates it when you launch.",
      value: "Set up",
      cta: null,
      meta: { spec_ready: true },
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
