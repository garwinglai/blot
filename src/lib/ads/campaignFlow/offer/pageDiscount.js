/**
 * Money off, found on the owner's own page. The one kind of offer Blot checks before using.
 *
 * ⚠️ OWNER CALL 2026-09-29: THE OFFER STEP IS GONE, EXCEPT FOR MONEY OFF. What the business
 * already gives a new customer (a free trial, a guarantee, free shipping) Blot uses in the ads
 * on its own judgement, ad by ad. Money off is different: it moves break-even, and a banner can
 * outlive the sale, so it is put to the owner once before any ad leads with it.
 *
 * Found in code, never by a model: whether the step exists at all must not depend on a read
 * that can vary. Deliberately narrow, because a false find costs the owner a question and a
 * missed one only means the ads do not mention it. Pure.
 */
const DISCOUNT = [
  /\b\d{1,2}\s?%\s?off\b/i,
  /\bsave\s+\d{1,2}\s?%/i,
  /(?:\$|£|€)\s?\d[\d,]*(?:\.\d{2})?\s+off\b/i,
  /\b(?:[Uu]se|[Ww]ith|[Ee]nter)\s+(?:the\s+)?[Cc]ode:?\s+[A-Z0-9]{3,}\b/,
  /\bbuy\s+one,?\s+get\s+one\b|\bbogo\b/i,
  /\b\d{1,2}\s?%\s+discount\b/i,
];

const MAX_SNIPPET = 110;

/** The sentence around a match, trimmed to something readable in one line. */
function snippet(text, index) {
  let at = 0;
  for (const part of text.split(/(?<=[.!?])\s+|\n+/)) {
    const from = text.indexOf(part, at);
    at = from + part.length;
    if (index < from || index >= at) continue;
    const line = part.replace(/\(https?:[^)]*\)/g, "").replace(/[#*_>|`[\]]/g, "").replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
    return line.length > MAX_SNIPPET ? `${line.slice(0, MAX_SNIPPET - 1).trimEnd()}…` : line;
  }
  return "";
}

/** Every place research read the owner's own words. */
function pageTexts(research) {
  const page = research?.sections?.page || {};
  return [
    page.promotion,
    ...(page.site_copy || []).map((p) => p?.text),
  ].filter((t) => typeof t === "string" && t.trim());
}

/** The first money-off offer on their page, as one line from it, or null. */
export function findPageDiscount(research) {
  for (const text of pageTexts(research)) {
    for (const re of DISCOUNT) {
      const m = re.exec(text);
      if (m) return snippet(text, m.index) || m[0];
    }
  }
  return null;
}
