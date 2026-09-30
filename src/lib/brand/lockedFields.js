/**
 * Brand kit locks: the fields a website re-import must leave alone.
 *
 * Stored on `branding.locked_fields` as
 *   { fields: ["business_description", ...], value_props: ["exact item text", ...] }
 * `fields` locks a whole field. `value_props` locks single "What it does" items,
 * so an owner can keep the two lines they wrote and let the scan refresh the rest.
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
  return { fields: [...new Set(fields)], value_props: valueProps };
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
  return { fields: n.fields, value_props };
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
