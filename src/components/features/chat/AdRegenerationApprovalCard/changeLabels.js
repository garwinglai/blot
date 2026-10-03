/** What each part of a redraft is called on the card. Shared by the card and its rows. */

// Keyed by both the copy field names a change carries and the row keys a
// conflict reports, so one map names everything the card ever has to say.
export const FIELD_LABELS = {
  headline: "Headline",
  primary_text: "Primary text",
  description: "Description",
  cta: "Button",
  asset: "Ad image",
  cards: "Carousel images",
};

export function labelOf(change) {
  return change.kind === "media" ? (change.label || "Ad image") : (FIELD_LABELS[change.field] || change.field);
}
