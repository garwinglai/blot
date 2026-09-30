/**
 * The brand kit's "What you sell" list, clamped the same way on both sides.
 *
 * The website scan fills `value_props`, and the owner edits it on the brand
 * kit tab. The tab caps what can be typed; the API route runs the
 * same clamp on write, so a script posting to the route gets the same limits.
 *
 * Clamps rather than rejects: an over-long line arrives trimmed, and a blank or
 * repeated line is dropped, instead of the whole save failing.
 */

export const VALUE_PROP_MAX_ITEMS = 8;
export const VALUE_PROP_MAX_CHARS = 160;

/** The "What it does" list as it is stored: trimmed, de-duplicated, capped. */
export function cleanValueProps(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const item of value) {
    const line = cleanLine(item);
    const key = line.toLowerCase();
    if (!line || seen.has(key)) continue;
    seen.add(key);
    out.push(line);
    if (out.length >= VALUE_PROP_MAX_ITEMS) break;
  }
  return out;
}

function cleanLine(item) {
  if (typeof item !== "string") return "";
  return item.replace(/\s+/g, " ").trim().slice(0, VALUE_PROP_MAX_CHARS).trim();
}
