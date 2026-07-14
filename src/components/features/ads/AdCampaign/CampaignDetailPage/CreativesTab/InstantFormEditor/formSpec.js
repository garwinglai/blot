/**
 * Shared spec helpers for the Instant Form editor.
 *
 * The editor works on a friendly spec (the same shape the API + Meta service
 * consume): { privacyPolicyUrl, standardFields, customQuestions, headline,
 * thankYouTitle, thankYouBody, websiteUrl }. These helpers give the editor a
 * complete object to bind inputs to and one place that knows the field labels.
 */

import { normalizePrivacyUrl } from "@/lib/ads/leadForm/normalizePrivacyUrl";

/** The contact fields the toggles expose, in Meta's display order. */
export const CONTACT_FIELDS = [
  { key: "full_name", label: "Full name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone number" },
];

const CONTACT_LABEL = Object.fromEntries(CONTACT_FIELDS.map((f) => [f.key, f.label]));

// Blot fills the starter thank-you copy so a fresh form is complete and valid
// out of the gate (Meta REQUIRES a thank-you title). The user edits or clears
// it. The privacy link + intro screen are left blank — the privacy link is the
// one thing we can't invent, and the intro screen is fully opt-in.
export const STARTER_TY_TITLE = "Thanks — we got it.";
export const STARTER_TY_BODY = "We'll be in touch shortly.";

/** Fill a partial/empty stored spec into a complete object the editor binds to. */
export function hydrateSpec(spec) {
  const s = spec || {};
  const fields = Array.isArray(s.standardFields) && s.standardFields.length
    ? s.standardFields
    : ["full_name", "email"];
  return {
    privacyPolicyUrl: s.privacyPolicyUrl || "",
    standardFields: fields,
    customQuestions: Array.isArray(s.customQuestions) ? s.customQuestions : [],
    // Intro screen is fully opt-in: both the headline AND the body must be set
    // for Meta to show a context card, so neither is pre-filled. A lone headline
    // can't form a valid card, so defaulting one in would just be dead weight.
    headline: s.headline || "",
    description: s.description || "",
    thankYouTitle: s.thankYouTitle ?? STARTER_TY_TITLE,
    thankYouBody: s.thankYouBody ?? STARTER_TY_BODY,
    websiteUrl: s.websiteUrl || "",
  };
}

/** Human label for a standard contact field key. */
export function contactLabel(key) {
  return CONTACT_LABEL[key] || key;
}

const SPEC_FIELDS = [
  "privacyPolicyUrl", "standardFields", "customQuestions",
  "headline", "description", "thankYouTitle", "thankYouBody", "websiteUrl",
];

/**
 * The fields the user actually changed this session — baseline vs current, both
 * hydrated. Applying just these to another ad (merge, not overwrite) is what
 * "Apply these changes to" means: the other ad keeps its own untouched fields.
 * Returns a partial spec of only the changed keys ({} when nothing changed).
 */
export function diffSpec(baseline, current) {
  const b = hydrateSpec(baseline);
  const c = hydrateSpec(current);
  const out = {};
  for (const k of SPEC_FIELDS) {
    if (JSON.stringify(b[k]) !== JSON.stringify(c[k])) out[k] = c[k];
  }
  return out;
}

/**
 * Meta requires a real privacy-policy URL before the form can be created. Uses
 * the same normalizer the API trusts, so the editor accepts "site.com/privacy"
 * as valid (green) — it gets tidied to https:// on save, no re-ask.
 */
export function isPrivacyValid(spec) {
  return !normalizePrivacyUrl(spec?.privacyPolicyUrl).error;
}
