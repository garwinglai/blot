/**
 * The brand palette as hex strings, split by what each colour is for (an accent, or the ground a
 * page sits on). Moved here from the old art director's prompt (migration item 6, 2026-10-05).
 */
// Brand colors come out of the scraper shaped { primary: [{hex}], secondary: [{hex}] }
// but a plain array of hex strings shows up too. Flatten either into hex strings.
export function hexes(colors) {
  return splitPalette(colors).all;
}

/** Roles that name the surface a page sits on rather than a brand accent. */
const GROUND_ROLES = new Set(["neutral", "ground", "background", "surface"]);

/**
 * The palette, split by what each colour is FOR.
 *
 * ⚠️ THE ROLE SURVIVED TWO LAYERS AND DIED HERE. brand_colors is stored as
 * `{ primary: [...], secondary: [...], neutral: [...] }` and normalizeColors keeps
 * the role on every entry — then this function walked the objects, pushed the hex,
 * and returned an unordered list. The art director was handed "Colors: #F4A798,
 * #795DA5" with nothing to say which was an accent and which was a ground.
 *
 * Two saturated hexes and no ground reads as "the brand IS these two colours", so
 * that is what got painted: live 2026-08-19, a white-site SaaS brand shipped one ad
 * on a full-frame violet field and another edge to edge in salmon. The rule saying
 * accents carry the type and the ground is free was already in the brief; it had
 * nothing to point at.
 */
export function splitPalette(colors) {
  const accents = [];
  const ground = [];
  const take = (v, role) => {
    if (!v) return;
    const bucket = GROUND_ROLES.has(String(role || "").toLowerCase()) ? ground : accents;
    if (typeof v === "string" && /^#?[0-9a-f]{3,8}$/i.test(v.trim())) bucket.push(v.trim());
    else if (typeof v === "object") {
      // An entry keeps its own role when it has one — normalizeColors stamps it —
      // and otherwise inherits the key it was filed under.
      if (typeof v.hex === "string") {
        const own = GROUND_ROLES.has(String(v.role || "").toLowerCase()) ? ground : bucket;
        own.push(v.hex.trim());
      } else Object.entries(v).forEach(([k, val]) => take(val, role || k));
    }
  };
  (Array.isArray(colors) ? colors : [colors]).forEach((c) => take(c, c?.role));
  const dedupe = (list) => [...new Set(list)];
  return {
    accents: dedupe(accents).slice(0, 4),
    ground: dedupe(ground).slice(0, 2),
    all: dedupe([...accents, ...ground]).slice(0, 4),
  };
}
