/**
 * Single source of truth for the follow-up user message the address card sends
 * when the user picks (or declines) an address. The card BUILDS this text; the
 * chat history DERIVES the card's resolved state by matching it back. Keeping
 * both on these constants means the "Address entered: …" label can never drift
 * from what the card actually sent — no free-text English parsing that rots when
 * the copy changes.
 */
export const ADDRESS_CONFIRM_PREFIX_DEFAULT = "Here's my business address: ";
export const ADDRESS_CONFIRM_PREFIX_ONEOFF = "Use this address just for this campaign: ";

/** The message the card sends on "Use this address". `saveDefault` picks the voice. */
export function buildAddressConfirmText(display, saveDefault) {
  const prefix = saveDefault ? ADDRESS_CONFIRM_PREFIX_DEFAULT : ADDRESS_CONFIRM_PREFIX_ONEOFF;
  return `${prefix}${display}.`;
}

/**
 * If `text` is one of the card's confirm messages, return the entered address
 * display string; otherwise null. A null return is how the caller distinguishes
 * "the user typed past the card without entering one" (skipped) from a confirm.
 */
export function parseAddressConfirm(text) {
  if (typeof text !== "string") return null;
  for (const prefix of [ADDRESS_CONFIRM_PREFIX_DEFAULT, ADDRESS_CONFIRM_PREFIX_ONEOFF]) {
    if (text.startsWith(prefix)) {
      return text.slice(prefix.length).replace(/\.\s*$/, "").trim() || null;
    }
  }
  return null;
}
