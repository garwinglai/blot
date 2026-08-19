/**
 * Editing one wording of an ad's copy without destroying the others.
 *
 * ⚠️ EVERY EDITOR FIELD USED TO REBUILD THE ARRAY FROM ONE STRING. HeadlineField
 * wrote `headlines: [{ text }]`, PrimaryTextField wrote `primary_texts: [{ text }]`,
 * and the API's mergeCopy REPLACES a sub-array rather than merging into it. That
 * was harmless while every array held exactly one item. The moment an ad carries
 * the four other wordings Meta rotates between, the first keystroke in the
 * headline box deletes three of them, silently, with no undo and nothing on
 * screen that ever showed they existed.
 *
 * So the field no longer owns the array. It owns ONE INDEX in it, and everything
 * else is carried through untouched.
 *
 * Pure — no React, no IO, so the rule is testable without rendering anything.
 */

/** Which copy array each editable field writes into. */
export const COPY_ARRAY = {
  primary_text: "primary_texts",
  headline: "headlines",
  description: "descriptions",
};

const slots = (copy, field) => {
  const key = COPY_ARRAY[field];
  const arr = key ? copy?.[key] : null;
  return Array.isArray(arr) ? arr : [];
};

const rebuild = (copy, field, nextSlots) => ({
  primary_texts: copy?.primary_texts || [],
  headlines: copy?.headlines || [],
  descriptions: copy?.descriptions || [],
  [COPY_ARRAY[field]]: nextSlots,
});

const slot = (text) => ({ text, length: String(text || "").length });

/** Every wording currently on this field, lead first. */
export function copyTexts(copy, field) {
  return slots(copy, field).map((s) => (typeof s?.text === "string" ? s.text : ""));
}

/** The wordings after the lead — the ones Meta rotates in. */
export function copyAlternates(copy, field) {
  return copyTexts(copy, field).slice(1);
}

/**
 * Write one index. An empty string at index 0 clears the field entirely (the
 * lead is what makes the ad complete); an empty string anywhere else removes
 * just that alternate, because a blank alternate is not a wording.
 */
export function withCopyAt(copy, field, index, text) {
  if (!COPY_ARRAY[field]) return copy;
  const current = copyTexts(copy, field);
  const value = typeof text === "string" ? text : "";

  if (index === 0 && !value.trim()) return rebuild(copy, field, []);
  if (index > 0 && !value.trim()) return withoutCopyAt(copy, field, index);

  const next = [...current];
  // A lead written into an empty field starts the list rather than landing at
  // index 0 of nothing.
  if (index >= next.length) next.push(value);
  else next[index] = value;
  return rebuild(copy, field, next.map(slot));
}

/** Drop one alternate. Index 0 is the lead and is never dropped this way. */
export function withoutCopyAt(copy, field, index) {
  if (!COPY_ARRAY[field] || index <= 0) return copy;
  const next = copyTexts(copy, field).filter((_, i) => i !== index);
  return rebuild(copy, field, next.map(slot));
}

/**
 * Append an empty alternate for the user to type into.
 *
 * Capped at Meta's five per field — the caller should hide the control at the
 * cap, but a UI that forgets must not produce an ad Meta rejects.
 */
export function withNewCopyVariant(copy, field, max = 5) {
  if (!COPY_ARRAY[field]) return copy;
  const current = copyTexts(copy, field);
  if (!current.length || current.length >= max) return copy;
  return rebuild(copy, field, [...current, ""].map(slot));
}
