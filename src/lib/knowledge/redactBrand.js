/*
 * Strip identifying brand and product names out of the free text that goes into
 * campaign_knowledge.
 *
 * That table has no user_id and is read by OTHER accounts, so a winner_reason
 * like "the Blot Studios serum hook beat the founder story" would leak one
 * customer's brand into a stranger's planning context. The lesson ("the
 * ingredient hook beat the founder story") is the part that transfers; the noun
 * is the part that must not.
 *
 * Deliberately conservative: it removes names we KNOW belong to the account
 * rather than guessing at proper nouns, because over-redacting turns a useful
 * insight into unreadable mush.
 */

// Longest first, so "Blot Studios" is consumed before the bare "Blot".
function termPattern(terms) {
  const cleaned = terms
    .filter((t) => typeof t === "string" && t.trim().length >= 3)
    .map((t) => t.trim())
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!cleaned.length) return null;
  // Trailing ('s|') so both "Acme's hook" and the plural "Acme Labs' hook" come
  // out clean instead of leaving a dangling apostrophe in someone else's context.
  return new RegExp(`\\b(?:${cleaned.join("|")})\\b('s|')?`, "gi");
}

/** Replace every known brand/product term in a string with "[brand]". */
export function redactText(value, terms) {
  if (typeof value !== "string" || !value) return value;
  const re = termPattern(terms);
  if (!re) return value;
  return value.replace(re, "[brand]").replace(/\s{2,}/g, " ").trim();
}

/**
 * Walk any JSON value and redact every string in it. Keys are left alone —
 * they're our own field names, never user text.
 */
export function redactDeep(value, terms) {
  if (typeof value === "string") return redactText(value, terms);
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, terms));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactDeep(v, terms)]));
  }
  return value;
}
