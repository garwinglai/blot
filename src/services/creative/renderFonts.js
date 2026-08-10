/**
 * Inline @font-face CSS for the ad renderer — real typefaces with no network.
 *
 * The renderer used to depend on a Google Fonts <link> and `waitUntil:
 * "networkidle0"`. That makes every render an outbound request on the critical
 * path: a slow font CDN costs seconds, and an unreachable one hangs to the 15s
 * timeout and kills the ad. When it half-fails the ad still renders, silently,
 * in the browser default face — a brand typeface that quietly does not load is
 * a broken ad we would have shipped without noticing.
 *
 * So we inline the one family we ship on disk (GT Walsheim, ~15KB per weight)
 * as base64 and make it the guaranteed tail of every font stack. Google Fonts
 * stays available for a brand kit that names some other family, but it is now
 * an enhancement rather than a dependency: if it never loads, text still sets
 * in a real typeface instead of Times New Roman.
 *
 * Read once and cached in module scope — a warm serverless instance renders a
 * whole batch without touching disk again.
 *
 * Requires ./public/fonts/** in next.config's outputFileTracingIncludes: nothing
 * in JS references these files, so the tracer cannot discover them on its own
 * and they would be missing from the deployed bundle.
 */

import { readFileSync } from "fs";
import { join } from "path";

/** The family name the inlined faces register under. */
export const LOCAL_FONT_FAMILY = "Blot Sans";

/**
 * Appended to every font stack so there is always a real face behind whatever
 * the brand kit asked for. Templates read a single family string, so the
 * fallback has to live inside that string (see deriveTypography).
 */
export const FONT_STACK_TAIL = `"${LOCAL_FONT_FAMILY}", system-ui, -apple-system, sans-serif`;

const FACES = [
  { file: "GT-Walsheim-Light.woff2", weight: 300 },
  { file: "GT-Walsheim-Regular.woff2", weight: 400 },
  { file: "GT-Walsheim-Medium.woff2", weight: 500 },
  { file: "GT-Walsheim-Bold.woff2", weight: 700 },
];

let cached = null;

/**
 * @returns {string} `@font-face` blocks as CSS, or "" if the files can't be read
 *   (fail soft — a missing local font degrades to the system stack, it does not
 *   break the render).
 */
export function inlineFontCss() {
  if (cached !== null) return cached;

  const blocks = [];
  for (const { file, weight } of FACES) {
    try {
      const buf = readFileSync(join(process.cwd(), "public", "fonts", file));
      blocks.push(
        `@font-face{font-family:"${LOCAL_FONT_FAMILY}";`
        + `src:url(data:font/woff2;base64,${buf.toString("base64")}) format("woff2");`
        + `font-weight:${weight};font-style:normal;font-display:block;}`,
      );
    } catch (err) {
      console.warn(`[renderFonts] couldn't inline ${file}: ${err.message}`);
    }
  }

  cached = blocks.join("\n");
  return cached;
}
