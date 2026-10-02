/**
 * Edits to the two rule lists in Business Context, kept pure so they can be tested.
 *
 * Off-limits rules ({ topic, reason }) and words to avoid (strings) are each unique ignoring
 * case, because a row is keyed by its text and Blot gains nothing from reading one twice.
 */
const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/** Adds `next`, or replaces `prev` with it in place. Any other row with the same rule goes. */
export function saveRule(items, next, prev = null) {
  const list = Array.isArray(items) ? items.filter((it) => it?.topic) : [];
  const at = prev ? list.findIndex((it) => same(it.topic, prev.topic)) : -1;
  const rest = list.filter((it, i) => i === at || !same(it.topic, next.topic));
  if (at === -1) return [...rest, next];
  return rest.map((it) => (same(it.topic, prev.topic) ? next : it));
}

export const removeRule = (items, topic) => (items || []).filter((it) => !same(it?.topic, topic));

/** "cheap, Cheap , free" → ["cheap", "free"]. */
export function splitWords(text) {
  const out = [];
  for (const w of String(text || "").split(",").map((s) => s.trim()).filter(Boolean)) {
    if (!out.some((o) => same(o, w))) out.push(w);
  }
  return out;
}

/** Adds `words`, or replaces `prev` with the one word in place. Duplicates are dropped. */
export function saveWords(items, words, prev = null) {
  const list = (Array.isArray(items) ? items : []).filter((w) => typeof w === "string" && w.trim());
  if (prev) {
    const next = words[0];
    return list.filter((w) => same(w, prev) || !same(w, next)).map((w) => (same(w, prev) ? next : w));
  }
  return [...list, ...words.filter((w) => !list.some((o) => same(o, w)))];
}

export const removeWord = (items, word) => (items || []).filter((w) => !same(w, word));
