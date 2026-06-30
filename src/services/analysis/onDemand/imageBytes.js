/**
 * Image helpers for the analyzer's vision calls. Shared by the creative path
 * (resolveImageBytes) and the landing-page audit (tileFullPageScreenshot), so the
 * download + downscale logic lives in one place.
 *
 * Why bytes, never URLs: Anthropic fetches image URLs server-side and honors the host's
 * robots.txt, so a Meta-CDN or Firecrawl-CDN URL can throw and kill the whole call. We
 * always download to bytes and send them inline.
 */

import sharp from "sharp";

/**
 * Download an image to downscaled JPEG bytes for the vision model. Anthropic resizes
 * anything over ~1568px anyway, so capping the long edge at 1024 cuts payload + latency
 * with no loss of analytical detail. Best-effort: null on any failure / oversize / timeout.
 */
export async function resolveImageBytes(url, timeoutMs = 5000) {
  if (!url) return null;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 15 * 1024 * 1024) return null; // skip empty / absurdly large
    try {
      const resized = await sharp(buf)
        .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toBuffer();
      return new Uint8Array(resized);
    } catch {
      return new Uint8Array(buf); // send the original if sharp can't decode it
    }
  } catch (err) {
    console.warn("[analyzer] image fetch failed:", String(url).slice(0, 80), err.message);
    return null;
  } finally {
    clearTimeout(t);
  }
}

// A full-page screenshot is tall; a single image downscaled to the vision model's ~1568px
// long edge turns the text illegible. Slice the page top-to-bottom into a few readable
// tiles instead, so Blot can analyze the WHOLE page (tile 1 = above the fold). Capped to
// bound tokens + latency; the page is normalized to a fixed width so tile heights are even.
const LP_TILE_WIDTH = 1024;
const LP_TILE_HEIGHT = 1400;
const LP_MAX_TILES = 6;

/**
 * Fetch a full-page screenshot URL and slice it into ordered top-to-bottom JPEG tiles.
 * Returns { tiles: Uint8Array[], truncated } or null on any failure. Best-effort.
 */
export async function tileFullPageScreenshot(url, timeoutMs = 15000) {
  if (!url) return null;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 30 * 1024 * 1024) return null;

    // Normalize to a fixed width first so tile heights are predictable, then slice.
    const normalized = await sharp(buf)
      .resize({ width: LP_TILE_WIDTH, withoutEnlargement: true })
      .png()
      .toBuffer();
    const meta = await sharp(normalized).metadata();
    const width = meta.width || LP_TILE_WIDTH;
    const height = meta.height || 0;
    if (!height) return null;

    const tiles = [];
    for (let top = 0; top < height && tiles.length < LP_MAX_TILES; top += LP_TILE_HEIGHT) {
      const h = Math.min(LP_TILE_HEIGHT, height - top);
      const tile = await sharp(normalized)
        .extract({ left: 0, top, width, height: h })
        .jpeg({ quality: 80 })
        .toBuffer();
      tiles.push(new Uint8Array(tile));
    }
    return { tiles, truncated: height > LP_MAX_TILES * LP_TILE_HEIGHT };
  } catch (err) {
    console.warn("[analyzer] screenshot tiling failed:", String(url).slice(0, 80), err.message);
    return null;
  } finally {
    clearTimeout(t);
  }
}
