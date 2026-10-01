/**
 * Brand kit locks: the fields a website re-import must leave alone.
 *
 * Stored on `branding.locked_fields` as
 *   { fields: ["business_description", ...], value_props: ["exact item text", ...] }
 * `fields` locks a whole field. `value_props` locks single "What it does" items,
 * so an owner can keep the two lines they wrote and let the scan refresh the rest.
 *
 * Business Context facts (business_facts) lock the same two ways: `fact_kinds` keeps a whole
 * section, `facts` keeps single rows by id. A re-import deletes every live fact neither one
 * covers, and the fresh read of the site fills the sections back in.
 *
 * Pure. A missing or malformed value reads as "nothing locked", because the
 * column may not exist yet and a lock must never be the reason a save fails.
 */
import { cleanValueProps } from "./whatYouSell";

/** Every field a re-import overwrites and the panel shows. Keyed by column. */
export const LOCKABLE_FIELDS = [
  "business_name", "industry", "business_description", "target_audience",
  "logo", "brand_colors", "typography_styles", "brand_voice", "words_to_avoid",
  "value_props", "positioning_notes", "brand_voice_examples",
];
const KNOWN = new Set(LOCKABLE_FIELDS);

/** The business_facts kinds, matching the table's check constraint. */
export const FACT_KINDS = ["how_it_works", "proof", "customer_words", "alternative", "brand_words", "detail"];
const KNOWN_KINDS = new Set(FACT_KINDS);
const MAX_FACT_LOCKS = 500;

const itemKey = (v) => String(v).replace(/\s+/g, " ").trim().toLowerCase();

export function normalizeLocks(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const fields = Array.isArray(src.fields) ? src.fields.filter((f) => KNOWN.has(f)) : [];
  const items = Array.isArray(src.value_props) ? src.value_props : [];
  const seen = new Set();
  const valueProps = [];
  for (const item of items) {
    if (typeof item !== "string" || !item.trim() || seen.has(itemKey(item))) continue;
    seen.add(itemKey(item));
    valueProps.push(item.trim());
  }
  const factKinds = Array.isArray(src.fact_kinds) ? src.fact_kinds.filter((k) => KNOWN_KINDS.has(k)) : [];
  const facts = Array.isArray(src.facts) ? src.facts.filter((id) => typeof id === "string" && id) : [];
  return {
    fields: [...new Set(fields)], value_props: valueProps,
    fact_kinds: [...new Set(factKinds)], facts: [...new Set(facts)].slice(-MAX_FACT_LOCKS),
  };
}

export const isLocked = (locks, field) => normalizeLocks(locks).fields.includes(field);

export function toggleLock(locks, field) {
  const n = normalizeLocks(locks);
  if (!KNOWN.has(field)) return n;
  const fields = n.fields.includes(field) ? n.fields.filter((f) => f !== field) : [...n.fields, field];
  return { ...n, fields };
}

export const isItemLocked = (locks, item) =>
  normalizeLocks(locks).value_props.some((v) => itemKey(v) === itemKey(item));

export function toggleItemLock(locks, item) {
  const n = normalizeLocks(locks);
  if (typeof item !== "string" || !item.trim()) return n;
  const value_props = isItemLocked(n, item)
    ? n.value_props.filter((v) => itemKey(v) !== itemKey(item))
    : [...n.value_props, item.trim()];
  return { ...n, value_props };
}

/** Known fields only, and an item lock only for an item the list still holds. */
export function clampLocks(raw, valueProps = []) {
  const n = normalizeLocks(raw);
  const present = Array.isArray(valueProps) ? valueProps.filter((v) => typeof v === "string") : [];
  const value_props = present.filter((v) => n.value_props.some((l) => itemKey(l) === itemKey(v)));
  return { ...n, value_props };
}

/**
 * What a re-import leaves in "What it does". A whole-list lock keeps the list.
 * Otherwise locked items stay, first and in their order, then the scan's lines,
 * deduped and capped like any save.
 */
export function mergeLockedValueProps(current, scanned, locks) {
  const kept = Array.isArray(current) ? current : [];
  if (isLocked(locks, "value_props")) return cleanValueProps(kept);
  const locked = kept.filter((v) => isItemLocked(locks, v));
  return cleanValueProps([...locked, ...(Array.isArray(scanned) ? scanned : [])]);
}

export const isFactKindLocked = (locks, kind) => normalizeLocks(locks).fact_kinds.includes(kind);

/** A fact is kept when its whole section is locked or the row itself is. */
export function isFactLocked(locks, fact) {
  const n = normalizeLocks(locks);
  return n.fact_kinds.includes(fact?.kind) || n.facts.includes(fact?.id);
}

export function toggleFactKindLock(locks, kind) {
  const n = normalizeLocks(locks);
  if (!KNOWN_KINDS.has(kind)) return n;
  const fact_kinds = n.fact_kinds.includes(kind) ? n.fact_kinds.filter((k) => k !== kind) : [...n.fact_kinds, kind];
  return { ...n, fact_kinds };
}

export function toggleFactLock(locks, id) {
  const n = normalizeLocks(locks);
  if (typeof id !== "string" || !id) return n;
  const facts = n.facts.includes(id) ? n.facts.filter((f) => f !== id) : [...n.facts, id];
  return { ...n, facts };
}
