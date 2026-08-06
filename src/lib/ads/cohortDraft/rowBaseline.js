/**
 * Row baselines — the concurrency guard for cohort-draft writes.
 *
 * Every write to an ad goes through PATCH /rows/:adIndex: the form's field
 * savers, the canvas, the chat's approval cards. They can't see each other, and
 * a row write carries an ABSOLUTE value, so the last writer silently wins. That
 * is fine for a form the user is typing into and wrong for a proposal drafted
 * minutes ago against a version of the ad that no longer exists.
 *
 * So a writer may state what it believed the row held (`if_matches`). If the row
 * has moved since, the write is refused and the caller is told what moved. The
 * guard lives at the endpoint rather than in any one caller, because the whole
 * point is to catch writers that don't know about each other.
 *
 * Opt-in by design: the form omits it (the user IS the current value and their
 * keystrokes shouldn't 409 against themselves), proposals send it.
 *
 * A baseline is expressed in the same vocabulary a proposal talks in — field
 * names, not storage shapes — so `if_matches` reads the same as the diff the
 * user approved.
 */

/** First non-empty variant of a copy slot, which is what the editor shows. */
export function firstVariantText(list) {
  if (!Array.isArray(list)) return "";
  return list.find((v) => v?.text && v.text.trim())?.text || "";
}

/** The value the ad carries today for one copy field. */
export function currentCopyValue(creative, field) {
  if (field === "cta") return creative?.cta || "";
  const key = field === "headline" ? "headlines"
    : field === "primary_text" ? "primary_texts"
      : "descriptions";
  return firstVariantText(creative?.copy?.[key]);
}

/** What `row_key` holds right now, in comparable form. */
export function readRowBaseline(creative, rowKey) {
  switch (rowKey) {
    case "copy":
      return {
        headline: currentCopyValue(creative, "headline"),
        primary_text: currentCopyValue(creative, "primary_text"),
        description: currentCopyValue(creative, "description"),
      };
    case "cta":
      return creative?.cta || "";
    case "asset":
      return creative?.asset_id || null;
    case "cards":
      return (creative?.cards || []).map((c) => c?.asset_id || null);
    default:
      return null;
  }
}

/**
 * Which parts of `expected` no longer match the ad. Empty array means the write
 * is safe.
 *
 * For `copy` only the fields the caller named are compared — a proposal that
 * touched the headline shouldn't 409 because the user edited the description.
 * That per-field precision is why this exists instead of a row-level version
 * number: it fails on the actual collision, not on any concurrent edit.
 */
export function findRowConflicts(creative, rowKey, expected) {
  // `undefined` is "no baseline given". `null` is a real one — "this ad had no
  // image when I drafted this" — and must still be checked, or a proposal built
  // on an empty box would happily overwrite an image added since.
  if (expected === undefined) return [];
  const actual = readRowBaseline(creative, rowKey);

  if (rowKey === "copy") {
    if (typeof expected !== "object") return [];
    return Object.keys(expected)
      .filter((field) => field in actual && !sameText(expected[field], actual[field]))
      .map((field) => ({ field, expected: expected[field] ?? "", actual: actual[field] ?? "" }));
  }

  if (rowKey === "cards") {
    const a = Array.isArray(expected) ? expected : [];
    const b = Array.isArray(actual) ? actual : [];
    const same = a.length === b.length && a.every((v, i) => v === b[i]);
    return same ? [] : [{ field: "cards", expected: a, actual: b }];
  }

  return sameText(expected, actual)
    ? []
    : [{ field: rowKey, expected: expected ?? "", actual: actual ?? "" }];
}

// Trailing whitespace is not a conflict — a proposal and the stored value can
// differ by a trim without meaning anyone changed anything.
function sameText(a, b) {
  return String(a ?? "").trim() === String(b ?? "").trim();
}
