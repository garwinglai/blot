/**
 * Reading the strategy document. Pure — no database, no clock, no I/O.
 *
 * Every predicate here answers a question a prompt block or a beat actually asks, and
 * the names say what they mean rather than what they check. `wasAgreed` exists so the
 * caller never has to remember that "settled" and "the owner actually said so" are
 * different things; diagnosisWasAgreed already learned that lesson the hard way.
 */

import {
  CAMPAIGN_STRATEGY_KEY, STATUS, SOURCE, emptyField, isFieldName,
} from "./strategyShape";

/**
 * The document for the product in scope, or null.
 *
 * ⚠️ PRODUCT-SCOPED, AND THE CALLER MUST PASS THE PRODUCT. Every scoping bug in the
 * current state came from a reader that forgot: a pin written while pricing product A
 * read as "the budget is done" after the owner switched to product B, so the ladder
 * skipped BUDGET for a product nothing had been priced for. Reading with no productId
 * returns null rather than the document, because "I do not know which product" must
 * never resolve to "here is some other product's strategy".
 */
export function readStrategy(conversation, { productId } = {}) {
  const doc = conversation?.metadata?.[CAMPAIGN_STRATEGY_KEY];
  if (!doc || typeof doc !== "object") return null;
  if (!productId || doc.product_id !== productId) return null;
  return doc;
}

/** One field's record, always a whole object even when the document has no entry. */
export function readField(doc, name) {
  if (!isFieldName(name)) return emptyField();
  const f = doc?.fields?.[name];
  return (f && typeof f === "object") ? { ...emptyField(), ...f } : emptyField();
}

/** The field's value, or null. The common case, so it gets the short name. */
export function fieldValue(doc, name) {
  return readField(doc, name).value;
}

export function fieldStatus(doc, name) {
  return readField(doc, name).status;
}

/**
 * Is this decided enough to build on? Settled OR stale.
 *
 * ⚠️ STALE COUNTS, AND THAT IS NOT A BUG. A stale field still holds the last agreed
 * value — it is flagged for re-confirmation, not emptied. Treating stale as undecided
 * would reopen a beat the owner already answered every time anything upstream moved,
 * which is the "asking twice is what makes a user repeat themselves" failure the beat
 * guidance already warns about. Callers that care about freshness ask isStale.
 */
export function isDecided(doc, name) {
  const s = fieldStatus(doc, name);
  return s === STATUS.SETTLED || s === STATUS.STALE;
}

export function isStale(doc, name) {
  return fieldStatus(doc, name) === STATUS.STALE;
}

/** Blot put it up and nobody has answered. Usable, not attributable. */
export function isProposed(doc, name) {
  return fieldStatus(doc, name) === STATUS.PROPOSED;
}

/**
 * May Blot say the owner agreed to this?
 *
 * Only when a person actually moved: they stated it, agreed to it, or corrected it.
 * A settled field whose source is blot_derived was settled by the system — legitimate,
 * and not something to put in the owner's mouth.
 */
export function wasAgreed(doc, name) {
  const f = readField(doc, name);
  if (f.status !== STATUS.SETTLED && f.status !== STATUS.STALE) return false;
  return f.source === SOURCE.OWNER_STATED
    || f.source === SOURCE.OWNER_AGREED
    || f.source === SOURCE.OWNER_CORRECTED;
}

/**
 * Every field needing the owner's eyes again, in field order.
 *
 * This is what a "your break-even moved" notice is built from, and what stops a stale
 * economics figure reaching the plan brief as though it were current.
 */
export function staleFields(doc) {
  const fields = doc?.fields || {};
  return Object.keys(fields).filter((k) => fields[k]?.status === STATUS.STALE);
}

/**
 * A one-line-per-field summary for a prompt block.
 *
 * Deliberately returns DATA, not a string: the block that renders it decides the
 * wording, and two renderers phrasing the same fact differently is how a model ends up
 * obeying one of them. Callers format; this reports.
 */
export function summarizeStrategy(doc) {
  const fields = doc?.fields || {};
  return Object.keys(fields).map((name) => ({
    name,
    status: fields[name]?.status || STATUS.UNSET,
    source: fields[name]?.source || null,
    agreed: wasAgreed(doc, name),
    value: fields[name]?.value ?? null,
  }));
}
