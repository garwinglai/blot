/**
 * Shared design primitives for the ad templates.
 *
 * These templates render at 1080px+ and get screenshotted, so every value here
 * is a real design decision, not a utility. Three rules they all follow:
 *
 * 1. NO GRADIENTS. Every template used to fill its empty states with a
 *    135deg indigo-to-purple ramp (#6366f1 → #a855f7 — Tailwind's default
 *    swatches). It reads as "AI generated this" to anyone who has seen a
 *    landing page since 2023, and it is banned outright by the design bar in
 *    CLAUDE.md. Solid brand colour or nothing.
 *
 * 2. NO FAKE PRODUCT. When there is no product photo, the old templates drew a
 *    rounded gradient rectangle where the product would go. That is the WORST
 *    case to get wrong, because "no product photo" is precisely the situation
 *    this whole feature exists to serve — so the most common render was a
 *    purple box pretending to be a product. Now the product slot returns
 *    nothing and the layout reflows into a typographic composition. An ad with
 *    confident type and no picture is a real ad; an ad with a placeholder in it
 *    is a screenshot of unfinished work.
 *
 * 3. TYPE CARRIES THE AD. Sizes step by content length so a short hook gets to
 *    be loud and a long one stays readable, instead of one fixed size that is
 *    wrong at both ends.
 */

export const MARGIN = 72;
export const GAP = 28;

/**
 * Neutral defaults. Reached only when a brand kit has no colour of that role,
 * so they must look deliberate on their own rather than "unset". Ink on paper
 * with a single strong accent is the safest composition in a feed, and it never
 * fights a product photo.
 */
export const INK = "#111111";
export const PAPER = "#FFFFFF";
export const MUTED = "#5A5A5A";
export const HAIRLINE = "#E4E4E4";

/** Resolve the brand palette with defaults that are choices, not fallbacks. */
export function palette(brandColors) {
  const bc = brandColors || {};
  return {
    primary: bc.primary || INK,
    secondary: bc.secondary || PAPER,
    accent: bc.accent || bc.primary || INK,
    background: bc.background || PAPER,
    text: bc.text || INK,
  };
}

/** Resolve the font stacks. deriveTypography already appends a local fallback. */
export function fonts(typography) {
  const tp = typography || {};
  return {
    heading: tp.headingFamily || "system-ui, sans-serif",
    body: tp.bodyFamily || tp.headingFamily || "system-ui, sans-serif",
  };
}

/**
 * Step a type size by how much text there is. A hook is the loudest thing in
 * the frame when it is six words and merely clear when it is thirty.
 */
export function fitSize(text, { max, min, longAt = 80, shortAt = 24 }) {
  const len = (text || "").length;
  if (!len) return max;
  if (len > longAt) return min;
  if (len < shortAt) return max;
  return Math.round((max + min) / 2);
}

/** True when there is a real image to show. The productless path is the default. */
export const hasImage = (url) => typeof url === "string" && url.length > 0;

/** A CTA that reads as a button without pretending to be a UI control. */
export function ctaStyle(pal, font) {
  return {
    display: "inline-block",
    background: pal.primary,
    color: contrastOn(pal.primary),
    fontSize: 26,
    fontWeight: 700,
    padding: "18px 36px",
    borderRadius: 10,
    fontFamily: font,
    letterSpacing: "-0.01em",
  };
}

/**
 * Pick black or white text for a background. Same WCAG relative-luminance math
 * the render-time contrast gate uses, applied up front so most ads never need
 * the corrective re-render.
 */
export function contrastOn(hex) {
  const raw = String(hex || "").replace("#", "");
  if (raw.length !== 6) return "#FFFFFF";
  const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const [r, g, b] = [0, 2, 4].map((i) => toLinear(parseInt(raw.substring(i, i + 2), 16) / 255));
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.45 ? INK : "#FFFFFF";
}
