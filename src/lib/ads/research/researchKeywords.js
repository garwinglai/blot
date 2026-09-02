/**
 * The owner's own search phrases, cleaned up enough to spend money on.
 *
 * ⚠️ PURE AND SEPARATE FROM THE INPUT, BECAUSE THE SERVER HAS TO APPLY THE SAME
 * RULES. A POST body is a POST body: the cap, the length and the de-duplication
 * are the client's manners and the route's defence, and two copies of them is how
 * a browser that trims differently sends a term the API then searches anyway.
 *
 * ⚠️ EACH KEYWORD IS ONE PAID AD LIBRARY CALL. That is the whole reason there is
 * a cap at all — five is already more searching than Blot does on its own.
 */

export const MAX_KEYWORDS = 5;
/** Long enough for "organic merino wool base layer", short enough to be a query. */
const MAX_LENGTH = 60;

/**
 * One phrase, trimmed and made safe to send.
 *
 * ⚠️ COMMAS GO, BECAUSE THE COMMA IS THE SEPARATOR IN THE FIELD ABOVE. A phrase
 * that kept one would be searched with punctuation the Ad Library treats as part
 * of the query.
 */
export function normalizeKeyword(raw) {
  return String(raw ?? "")
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LENGTH);
}

/**
 * Same words in any order are the same search, so they are the same keyword.
 *
 * ⚠️ THE AD LIBRARY IGNORES WORD ORDER — `search_type=keyword_unordered` — so
 * "wool socks merino" and "merino wool socks" are literally one query. Letting
 * both in spends twice for one result set, which is the same trap the retry
 * prompt fell into (see the round loop in competitorResearch.js).
 */
export function keywordKey(raw) {
  return normalizeKeyword(raw).toLowerCase().split(" ").filter(Boolean).sort().join(" ");
}

/** Add one phrase to a list, or return the list unchanged if it does not belong. */
export function addKeyword(list, raw) {
  const current = Array.isArray(list) ? list : [];
  const value = normalizeKeyword(raw);
  if (!value || current.length >= MAX_KEYWORDS) return current;
  const key = keywordKey(value);
  if (current.some((k) => keywordKey(k) === key)) return current;
  return [...current, value];
}

/** Everything a caller sent, cleaned, de-duplicated and capped. */
export function cleanKeywords(raw) {
  return (Array.isArray(raw) ? raw : []).reduce((acc, k) => addKeyword(acc, k), []);
}
