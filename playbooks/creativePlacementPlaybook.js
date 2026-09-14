/**
 * Creative placement playbook — where each element goes (ad display vs on image).
 * Used by generateCreativeBatch for deterministic suggestions.
 * CTA: Meta button only (never on image). Primary text: Meta native only (never on image).
 *
 * @see Meta link_data: message, name, call_to_action
 */

export const PLAYBOOK_META = {
  summary: "Which words belong on the picture and which belong in the ad itself. The button text and the main caption are always Meta's own fields, never painted into the image.",
  usedFor: "Sets which button options are allowed for each campaign goal, and keeps ad wording out of artwork where it could not be edited or swapped later.",
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "Meta link_data API", url: "https://developers.facebook.com/docs/marketing-api/reference/ad-creative-link-data/", accessed: "2026-01-15" },
  ],
  valuesToVerify: ["META_CTA_TYPES"],
};

