/**
 * The left column of a launch-check row: what the check is ABOUT, in a noun.
 *
 * The gate's own `title` is a sentence written for the failing state ("No pixel
 * found", "Pick what counts as a lead"). Seven sentences stacked is what made
 * this page unscannable — the eye had no fixed column to run down. The noun is
 * the anchor; the sentence moves into the row's body where it belongs.
 *
 * A gate with no entry falls back to its title, so a new check still renders.
 */
export const GATE_LABELS = {
  meta_account: "Ad account",
  facebook_page: "Facebook page",
  funding_source: "Payment",
  pixel: "Pixel",
  conversion_event: "Conversion event",
  lead_form: "Instant form",
  destination: "Ad links",
};

export function gateLabel(id, fallback) {
  return GATE_LABELS[id] || fallback || "Check";
}
