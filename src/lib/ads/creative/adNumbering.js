/**
 * How an ad is NUMBERED when a person reads it.
 *
 * ⚠️ THE INDEX AND THE NAME ARE DIFFERENT THINGS, and conflating them leaked to a
 * live owner on 2026-09-09. Blot described two ads as "Ad 1" and "Ad 2" while it was
 * proposing them, then reported the failure as "Ad 0 is locked in. Ad 1 keeps failing
 * to draft" — so the ad it called Ad 1 in one message was Ad 0 in the next, and the
 * one that failed had been called Ad 2. The owner could not tell which ad was broken.
 *
 * `ad_index` is a KEY. It is 0-based because it indexes an array, it is the join
 * between an approved scene and its cohort box, and it must never shift. Nothing here
 * changes that. This is only about the LABEL, which is 1-based because that is how
 * people count things.
 *
 * Rule of thumb: if a string is going to reach a human, it goes through here. If a
 * number is going into a tool argument or a database row, it does not.
 */

/** "Ad 1" for index 0. */
export function adLabel(index) {
  const i = Number(index);
  return Number.isInteger(i) && i >= 0 ? `Ad ${i + 1}` : "that ad";
}

/**
 * A list of indexes as a person would say it: "Ad 1", "Ad 1 and Ad 2",
 * "Ad 1, Ad 2 and Ad 3". Returns "" for an empty list so callers can guard on it.
 */
export function adLabelList(indexes) {
  const labels = (Array.isArray(indexes) ? indexes : [])
    .filter((i) => Number.isInteger(Number(i)) && Number(i) >= 0)
    .map(adLabel);
  if (labels.length === 0) return "";
  if (labels.length === 1) return labels[0];
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/**
 * The instruction that keeps Blot's own prose consistent with these labels.
 *
 * ⚠️ THE PROMPT RULE IS LOAD-BEARING, not decoration. Most ad numbers a user reads
 * are written by the model, not by the strings above — the tool results are what it
 * copies from. So tools hand back a human label AND the raw index, and this tells the
 * model which of the two is for saying out loud.
 */
export const AD_NUMBERING_RULE = `AD NUMBERS THE USER SEES START AT 1, ALWAYS. Internally an ad's key (ad_index) is 0-based, and tool results carry both — a raw ad_index for you to pass back to tools, and a human label like "Ad 1" for you to say. Say the LABEL and never the index: the first ad is "Ad 1", not "Ad 0". Getting this wrong is worse than it sounds, because you will have called the same ad by two different numbers in two consecutive messages, and the user cannot tell which one you mean. When the user says a number back to you, they mean the label too — "redo ad 2" is ad_index 1.`;
