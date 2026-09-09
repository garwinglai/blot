/**
 * rasterizeForModel — hand the image model only images it can actually decode.
 *
 * ## Why this exists
 *
 * An advertiser uploads their logo as an SVG, which is exactly what a real brand
 * hands you, and every image generation on that account stops working. Fal
 * fetches each `image_urls` entry and decodes it; a vector file has no pixels to
 * decode, so the whole request comes back
 *
 *     422 invalid_request   loc: ["prompt"]
 *     "Could not generate images with the given prompts and images."
 *
 * That error names the PROMPT, mentions no file, and returns in under a second.
 * Nothing in it points at the logo, so a perfectly good account reads as "the
 * image service is broken". It isn't: ONE undecodable entry fails the WHOLE call
 * while every other image in the array was fine.
 *
 * Measured against fal-ai/nano-banana-pro/edit on 2026-09-08, same prompt, same
 * account, one image at a time:
 *
 *     reference .webp   alone  → renders  (20.5s)
 *     product   .jpg    alone  → renders  (15.7s)
 *     both together            → renders  (21.4s)
 *     logo      .svg    alone  → 422      ( 0.7s)
 *
 * ## Why rasterize instead of dropping the image
 *
 * Dropping is the one-line fix and it silently re-opens the bug resolveBrandLogo
 * exists to close: an ad ships wearing the REFERENCE brand's mark because ours
 * never reached the model. Vector is the common case for a logo — it is what a
 * press kit ships and what a site scrape returns — so "don't upload an SVG" is
 * not a constraint we get to push onto the advertiser.
 *
 * The stored asset is left alone. The vector is the better artwork everywhere
 * else; only the model needs pixels, so only the model call converts.
 *
 * ## Cost
 *
 * Nothing is fetched on the common path. A URL is inspected by extension only,
 * and anything that isn't a known vector format is passed straight through, so a
 * generation with three JPEGs does exactly what it did before.
 */

import { loadSharp } from "@/services/assets/loadSharp";

/** Vector formats no image model can decode. */
const VECTOR_EXTENSIONS = new Set([".svg", ".svgz"]);

/**
 * A logo never needs more than this, and it keeps the inlined data URI small
 * enough that the request body stays comfortably inside fal's limits.
 */
const MAX_RASTER_PX = 1024;

/**
 * An SVG carries no pixel dimensions of its own, so sharp renders it at 72dpi by
 * default — a 32pt mark becomes an unusable thumbnail. Rendering at a high
 * density and then fitting to MAX_RASTER_PX gives a crisp raster whatever the
 * source viewBox happens to be.
 */
const SVG_DENSITY = 384;

/** Refuse to inline anything absurd; dropping beats a request fal will reject. */
const MAX_DATA_URI_BYTES = 4 * 1024 * 1024;

/**
 * The URL's file extension, lowercased, with any query string (signed-storage
 * tokens carry one) and fragment removed. Returns "" when there isn't one.
 */
export function extensionOf(url) {
  if (!url || typeof url !== "string") return "";
  let pathname = url;
  try {
    pathname = new URL(url).pathname;
  } catch {
    // Not absolute (or a data: URI) — fall back to trimming by hand.
    pathname = url.split("#")[0].split("?")[0];
  }
  const lastDot = pathname.lastIndexOf(".");
  const lastSlash = pathname.lastIndexOf("/");
  if (lastDot === -1 || lastDot < lastSlash) return "";
  return pathname.slice(lastDot).toLowerCase();
}

/**
 * Is this a vector file the image model will choke on?
 *
 * Deliberately extension-only. Content-sniffing every URL would add a network
 * round trip to every generation to catch a case that has never occurred — our
 * own storage keeps the original filename, and remote logos keep theirs.
 */
export function isVectorUrl(url) {
  if (typeof url === "string" && url.startsWith("data:")) {
    return url.slice(5, 30).includes("svg");
  }
  return VECTOR_EXTENSIONS.has(extensionOf(url));
}

/**
 * Fetch a vector image and render it to a PNG data URI the model can read.
 *
 * A data URI rather than a storage upload on purpose: fal accepts one inline
 * (verified 2026-09-08), and it keeps this a pure function of the URL — no new
 * bucket write, no cleanup job, and nothing to leak if a generation fails.
 *
 * @returns {Promise<string|null>} a `data:image/png;base64,…` URI, or null when
 *   the image can't be fetched or rendered. Null means "drop it": a missing logo
 *   is a worse ad, but an undecodable one is no ad at all.
 */
export async function rasterizeVectorUrl(url, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const sharp = await loadSharp();
  if (!sharp) return null;

  let bytes;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res.ok) {
      console.warn(`[fal/rasterize] fetch failed: HTTP ${res.status}`);
      return null;
    }
    bytes = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    console.warn(`[fal/rasterize] fetch threw: ${err?.message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }

  try {
    const png = await sharp(bytes, { density: SVG_DENSITY })
      .resize({ width: MAX_RASTER_PX, height: MAX_RASTER_PX, fit: "inside" })
      .png()
      .toBuffer();
    const uri = `data:image/png;base64,${png.toString("base64")}`;
    if (uri.length > MAX_DATA_URI_BYTES) {
      console.warn(`[fal/rasterize] rendered ${uri.length}b, over the inline cap — dropping`);
      return null;
    }
    return uri;
  } catch (err) {
    console.warn(`[fal/rasterize] render threw: ${err?.message}`);
    return null;
  }
}

/**
 * Convert every vector URL in the list, preserving ORDER.
 *
 * Order is load-bearing: buildReplicationInstruction refers to the images by
 * position ("the first image is the reference, the second is a product"), so a
 * converted entry must land in the same slot and a dropped one must be reported
 * rather than silently closing the gap.
 *
 * @param {string[]} urls
 * @returns {Promise<{urls: string[], dropped: string[]}>} `dropped` holds the
 *   originals that could not be rendered, for the caller to log or mention.
 */
export async function prepareImageUrlsForModel(urls, opts = {}) {
  const list = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
  // Fast path: nothing vector, nothing to do, no allocation beyond the filter.
  if (!list.some(isVectorUrl)) return { urls: list, dropped: [] };

  const converted = await Promise.all(
    list.map((url) => (isVectorUrl(url) ? rasterizeVectorUrl(url, opts) : Promise.resolve(url))),
  );

  const out = [];
  const dropped = [];
  converted.forEach((result, i) => {
    if (result) out.push(result);
    else dropped.push(list[i]);
  });
  return { urls: out, dropped };
}
