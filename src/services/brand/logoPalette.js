/**
 * Brand colours read off the logo itself, from its actual pixels.
 *
 * ⚠️ THIS EXISTS BECAUSE THE STYLESHEET LIES. Firecrawl's `branding.colors` is
 * measured off CSS, which sounds authoritative and is not: the most-declared
 * colour on a page is routinely a link blue, a Shopify theme default, a button
 * the owner never chose, or the near-black of body text. Owner's call
 * 2026-09-10, after seeing it come out wrong for a lot of accounts. The logo is
 * the one asset on a site whose colours somebody definitely picked on purpose.
 *
 * ⚠️ DETERMINISTIC, NOT A VISION CALL. Asking a model what colour a logo is
 * returns a plausible hex, not the hex — it will say "#C8102E" for a red that is
 * actually #CE0E2D, and nobody downstream can tell. Counting pixels cannot be
 * approximately right. This is the house rule: pixels are arithmetic, models are
 * for judgement. See PRODUCTION-GRADE.md.
 *
 * ⚠️ IT RETURNS [] RATHER THAN GUESSING. A missing logo has no pixels, and sharp
 * is a native module that may not load at all (see loadSharp). Both paths return
 * an empty array so the caller falls back to what it did before rather than to
 * something invented.
 *
 * ⚠️ THE HOMEPAGE SCREENSHOT WAS TRIED AS A SECOND READING AND IT IS WORSE THAN
 * THE STYLESHEET. DO NOT ADD IT BACK. The idea was sound — most logos are
 * monochrome, so ask which colour you actually SEE rather than which colour is
 * declared most — and it died on real captures, 1280x900, 2026-09-10:
 *
 *   apple.com       58% of the page is blue, from that week's hero image
 *   blot.dev        the brand plum covers 4.2%, under any usable floor
 *   nomohaus        the winner is a pale yellow out of a product photograph
 *
 * A homepage is mostly photography, and photography is not branding. It reports
 * whatever campaign is running this week with total confidence. The two cases it
 * was built to fix are the two it got wrong.
 *
 * ⚠️ AND A MONOCHROME LOGO IS NOT EVIDENCE OF A MONOCHROME BRAND. Reporting
 * black and white whenever the mark has no colour in it was tried too: it fixes
 * apple.com and breaks blot.dev, whose logo is monochrome and whose brand is
 * plum. The logo says what the logo is. It does not get a vote on the rest.
 */

import { loadSharp } from "@/services/assets/loadSharp";

/** Logos are small. Anything this big is a hero image that was mislabelled. */
const MAX_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 8000;

/**
 * ⚠️ THE WHOLE LOGO IS SQUASHED INTO 64x64 BEFORE ANYTHING IS COUNTED. Sampling
 * every pixel of a 2000px PNG is a hundred times the arithmetic for the same
 * answer, and the downscale doubles as a cheap denoise: JPEG ringing and
 * anti-aliased edges average into their neighbours instead of each contributing
 * a slightly different near-miss of the brand colour to the tally.
 */
const SAMPLE_EDGE = 64;

/**
 * What counts as a colour rather than as ink, paper or chrome.
 *
 * ⚠️ THE NEUTRAL FILTER IS THE ENTIRE POINT. Almost every logo is mostly white
 * or transparent background with black or dark-grey type on it, so an unfiltered
 * count returns "#FFFFFF and #000000" for every brand on earth. Saturation is
 * what separates a chosen colour from the two colours a printer gives you free.
 */
const MIN_SATURATION = 0.18;
const MIN_LIGHTNESS = 0.08;
const MAX_LIGHTNESS = 0.93;
/**
 * ⚠️ MEASURED AGAINST THE LOGO'S COLOURED PIXELS, NOT AGAINST THE WHOLE SQUARE.
 * Nearly every logo is a small mark on a large empty field, so judging its red
 * against the full image would put a perfectly good brand colour at 3% and throw
 * it away.
 */
const LOGO_MIN_SHARE = 0.06;


function rgbToHsl(r, g, b) {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === R) h = ((G - B) / d + (G < B ? 6 : 0)) / 6;
  else if (max === G) h = ((B - R) / d + 2) / 6;
  else h = ((R - G) / d + 4) / 6;
  return { h: h * 360, s, l };
}

const hex = (r, g, b) =>
  `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

/**
 * ⚠️ PIXELS ARE BUCKETED BY HUE, NOT BY EXACT VALUE. A logo rendered from an SVG
 * or squashed through a JPEG holds hundreds of near-identical reds, so counting
 * exact hexes gives every one of them a count of three and no winner. Twelve
 * 30-degree hue bins put one brand colour in one bucket.
 *
 * ⚠️ AND THE BIN IS BY HUE ALONE, WHICH IS THE FIX FOR A REAL BUG. Splitting the
 * bins by lightness as well looked more precise and was wrong: every mark on a
 * pale background has an anti-aliased rim a shade or two lighter than itself, so
 * a plain red square on white reported "#C70E2C and #DA6074" — the brand colour
 * and its own blurred edge, presented as a two-colour palette. Same hue, one
 * colour. Caught by the first test written against it.
 *
 * A logo holding a navy AND a sky blue now reports whichever covers more of the
 * mark rather than both, and that is the right trade: the tint case is common
 * and produces nonsense, the two-blues case is rare and produces something true
 * but incomplete.
 */
const HUE_BINS = 12;

/**
 * ⚠️ THE HEX IS THE AVERAGE OF THE BIN'S BIGGEST LIGHTNESS BAND, NOT OF THE
 * WHOLE BIN. Averaging a solid red together with the pale rim around it lands
 * between the two, on a colour that is nowhere in the logo. Tracking bands
 * inside the bin lets the rim count toward how DOMINANT the colour is while
 * leaving the reported value the one the mark is actually painted in.
 */
function addPixel(bins, { h, l }, r, g, b) {
  const bin = Math.floor(h / (360 / HUE_BINS)) % HUE_BINS;
  const band = Math.floor(Math.min(l, 0.999) * 5);
  const entry = bins.get(bin) || { n: 0, bands: new Map() };
  entry.n += 1;
  const acc = entry.bands.get(band) || { n: 0, r: 0, g: 0, b: 0 };
  acc.n += 1;
  acc.r += r;
  acc.g += g;
  acc.b += b;
  entry.bands.set(band, acc);
  bins.set(bin, entry);
}

function binHex(entry) {
  const top = [...entry.bands.values()].sort((a, b) => b.n - a.n)[0];
  return hex(top.r / top.n, top.g / top.n, top.b / top.n);
}

/**
 * The pixel count, shared by both readings.
 *
 * @param {Buffer} bytes
 * @param {{edge: number, minShare: number, ofAllPixels: boolean}} opts
 * @returns {Promise<{colors: string[], ink: string|null, read: boolean}>}
 *   `ink` is the darkest neutral the image is actually painted in — the black of
 *   a monochrome wordmark — and `read` says whether there were any pixels to
 *   count at all, so a failed fetch is never mistaken for a monochrome brand.
 */
async function countPixels(bytes, { edge, minShare, ofAllPixels }) {
  const sharp = await loadSharp();
  if (!sharp || !bytes?.length) return { colors: [], ink: null, read: false };

  let raw;
  try {
    /**
     * ⚠️ `density` IS FOR SVG LOGOS AND IT IS NOT OPTIONAL. libvips renders an
     * SVG at 72dpi by default, so a wordmark comes out a few pixels tall and its
     * colour count is noise. It is ignored for raster input.
     */
    raw = await sharp(bytes, { density: 192, failOn: "none" })
      .resize(edge, edge, { fit: "inside", withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer();
  } catch (err) {
    console.error("[brandPalette] could not decode image:", err?.message);
    return { colors: [], ink: null, read: false };
  }

  const bins = new Map();
  let coloured = 0;
  let opaque = 0;
  // The darkest neutral seen, weighted by how much of it there is: the ink a
  // monochrome mark is drawn in, rather than one stray dark antialiased pixel.
  const inks = new Map();

  for (let i = 0; i + 3 < raw.length; i += 4) {
    // Half-transparent pixels are the edge of the mark blending into whatever is
    // behind it, which is a colour the image does not actually contain.
    if (raw[i + 3] < 128) continue;
    opaque += 1;
    const [r, g, b] = [raw[i], raw[i + 1], raw[i + 2]];
    const hsl = rgbToHsl(r, g, b);

    if (hsl.s < MIN_SATURATION || hsl.l < MIN_LIGHTNESS || hsl.l > MAX_LIGHTNESS) {
      if (hsl.l < 0.35) {
        const key = Math.floor(hsl.l * 20);
        const acc = inks.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        acc.n += 1;
        acc.r += r;
        acc.g += g;
        acc.b += b;
        inks.set(key, acc);
      }
      continue;
    }

    coloured += 1;
    addPixel(bins, hsl, r, g, b);
  }

  if (!opaque) return { colors: [], ink: null, read: false };

  const denominator = ofAllPixels ? opaque : coloured;
  const colors = denominator
    ? [...bins.values()]
      .filter((entry) => entry.n / denominator >= minShare)
      .sort((a, b) => b.n - a.n)
      .slice(0, 2)
      .map(binHex)
    : [];

  const darkest = [...inks.values()].sort((a, b) => b.n - a.n)[0];
  return {
    colors,
    ink: darkest ? hex(darkest.r / darkest.n, darkest.g / darkest.n, darkest.b / darkest.n) : null,
    read: true,
  };
}

/**
 * ⚠️ THE WHOLE IMAGE IS SQUASHED BEFORE ANYTHING IS COUNTED. Sampling every
 * pixel of a 2000px PNG is a hundred times the arithmetic for the same answer,
 * and the downscale doubles as a cheap denoise: JPEG ringing and anti-aliased
 * edges average into their neighbours instead of each contributing a slightly
 * different near-miss of the brand colour to the tally.
 */
const LOGO_EDGE = 64;

/**
 * @param {Buffer} bytes  the logo file, as downloaded
 * @returns {Promise<string[]>} up to two hexes, most used first, or []
 */
export async function paletteFromLogoBytes(bytes) {
  const { colors } = await countPixels(bytes, {
    edge: LOGO_EDGE, minShare: LOGO_MIN_SHARE, ofAllPixels: false,
  });
  return colors;
}

/**
 * @param {string|null} url
 * @returns {Promise<Buffer|null>}
 */
async function download(url) {
  if (!url || typeof url !== "string") return null;
  try {
    // Same treatment fetchAndSaveLogo gives this URL: a hard timeout, because it
    // points at somebody else's server and this runs while a stranger waits.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > MAX_BYTES) return null;
      return buf;
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    console.error("[brandPalette] could not fetch image:", err?.message);
    return null;
  }
}

/**
 * @param {string|null} logoUrl
 * @returns {Promise<string[]>} up to two hexes, most used first, or []
 */
export async function paletteFromLogoUrl(logoUrl) {
  return paletteFromLogoBytes(await download(logoUrl));
}
