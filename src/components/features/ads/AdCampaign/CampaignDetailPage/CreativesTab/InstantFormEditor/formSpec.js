/**
 * Shared spec helpers for the Instant Form editor.
 *
 * The editor works on a friendly spec (the same shape the API + Meta service
 * consume): { privacyPolicyUrl, standardFields, customQuestions, headline,
 * thankYouTitle, thankYouBody, websiteUrl }. These helpers give the editor a
 * complete object to bind inputs to and one place that knows the field labels.
 */

/** The contact fields the toggles expose, in Meta's display order. */
export const CONTACT_FIELDS = [
  { key: "full_name", label: "Full name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone number" },
];

const CONTACT_LABEL = Object.fromEntries(CONTACT_FIELDS.map((f) => [f.key, f.label]));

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
    headline: s.headline || "",
    thankYouTitle: s.thankYouTitle || "",
    thankYouBody: s.thankYouBody || "",
    websiteUrl: s.websiteUrl || "",
  };
}

/** Human label for a standard contact field key. */
export function contactLabel(key) {
  return CONTACT_LABEL[key] || key;
}

/** Meta requires a real privacy-policy URL before the form can be created. */
export function isPrivacyValid(spec) {
  return /^https?:\/\/.+/i.test((spec?.privacyPolicyUrl || "").trim());
}
