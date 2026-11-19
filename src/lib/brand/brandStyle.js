/**
 * The brand's look, flattened into the two things anything drawing text needs:
 * a list of hex colours and a list of font family names.
 *
 * Both the scraper and the brand-kit editor store these in more than one shape
 * (a flat array of strings, a grouped { primary: [{hex}] } object, font objects
 * with a `family` or a `name`), and every consumer that wanted them was writing
 * its own flattener or, more often, hardcoding a default and moving on. The
 * canvas editor ended up with black Inter and a red/blue/green swatch row while
 * the ads it was editing were rust and cream.
 *
 * Pure and dependency-free so both the client (toolbars, layer defaults) and the
 * server (AI edit instructions) read the same values.
 */

const HEX = /^#?[0-9a-f]{3,8}$/i;

/** Hex strings out of any of the stored colour shapes, deduped, brand order kept. */
export function brandColors(source, limit = 6) {
  const out = [];
  const take = (v) => {
    if (!v) return;
    if (typeof v === "string") {
      const s = v.trim();
      if (HEX.test(s)) out.push(s.startsWith("#") ? s : `#${s}`);
      return;
    }
    if (typeof v === "object") {
      if (typeof v.hex === "string") return take(v.hex);
      if (typeof v.value === "string") return take(v.value);
      Object.values(v).forEach(take);
    }
  };
  (Array.isArray(source) ? source : [source]).forEach(take);
  return [...new Set(out.map((c) => c.toLowerCase()))].slice(0, limit);
}

/**
 * The brand's one color: the kit's primary, else its first, however it was stored. Pure.
 * One reading, so the ad writer, the chat and the drawing agree on which color is the brand's.
 */
export function brandPrimary(source) {
  const primary = Array.isArray(source) ? source.find((c) => c?.role === "primary") || source[0] : source?.primary?.[0] || source;
  return brandColors(primary, 1)[0] || null;
}

/** Font family names out of any of the stored typography shapes. */
export function brandFonts(source, limit = 4) {
  const out = [];
  const take = (v) => {
    if (!v) return;
    if (typeof v === "string" && v.trim()) return out.push(v.trim());
    if (typeof v === "object") {
      const name = v.family || v.font_family || v.name || v.fontFamily;
      if (typeof name === "string" && name.trim()) out.push(name.trim());
    }
  };
  (Array.isArray(source) ? source : [source]).forEach(take);
  return [...new Set(out)].slice(0, limit);
}

/**
 * The darkest colour in the palette, for text that has to be readable — the
 * brand's own ink rather than a generic near-black. Falls back to null when the
 * palette is empty or unparseable, which callers read as "use the default".
 */
export function brandInk(colors) {
  const list = brandColors(colors);
  let best = null;
  let bestLum = Infinity;
  for (const c of list) {
    const lum = luminance(c);
    if (lum == null) continue;
    if (lum < bestLum) { bestLum = lum; best = c; }
  }
  // A pale "darkest" means the brand has no usable text colour, and forcing
  // cream type onto an unknown photo is worse than a safe default.
  return bestLum <= 0.6 ? best : null;
}

function luminance(hex) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  if (full.length < 6) return null;
  const n = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(n)) return null;
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
