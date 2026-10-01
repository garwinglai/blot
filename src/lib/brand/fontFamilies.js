/**
 * The brand's own typefaces, as family names, from however the kit stored them. Pure.
 *
 * Stored as [mode, ...values] (lib/utils/typography): "fonts" mode holds font names, "styles"
 * mode holds labels like "Sans-Serif" that name no font. Parsed { mode, values } and
 * { family } objects are read too.
 */
export function fontFamilies(typography, max = 2) {
  const t = typography;
  let names = [];
  if (t && !Array.isArray(t) && typeof t === "object") names = t.mode === "fonts" ? t.values || [] : [];
  else if (Array.isArray(t) && (t[0] === "fonts" || t[0] === "styles")) names = t[0] === "fonts" ? t.slice(1) : [];
  else if (Array.isArray(t)) names = t.map((x) => (typeof x === "object" ? x?.family : null));
  const clean = names.filter((n) => typeof n === "string" && n.trim()).map((n) => n.trim());
  return [...new Set(clean)].slice(0, max);
}
