/**
 * Image helpers for the analyzer's vision calls. Shared by the creative path
 * (resolveImageBytes) and the landing-page audit (tileFullPageScreenshot), so the
 * download + downscale logic lives in one place.
 *
 * Why bytes, never URLs: Anthropic fetches image URLs server-side and honors the host's
 * robots.txt, so a Meta-CDN or Firecrawl-CDN URL can throw and kill the whole call. We
 * always download to bytes and send them inline.
 */

import { loadSharp } from "@/services/assets/loadSharp";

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
    const sharp = await loadSharp();
    if (!sharp) return new Uint8Array(buf); // no resizer here — the model can still read the original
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
// long edge turns the text illegible. Slice the page top-to-bottom into readable tiles instead,
// so Blot can analyze the WHOLE page. Capped to bound tokens + latency.
//
// ONE TILE IS ONE SCREEN OF THAT DEVICE. That is the whole design: it makes "section 1 is what a
// visitor sees before scrolling" literally true rather than approximate, on both viewports, and it
// gives the viewer a section number it can turn back into a scroll position.
//
// Both viewports are read because both get traffic, and they fail in DIFFERENT ways: a page can be
// clean on a phone and have a broken nav or an empty six-foot hero on a desktop, and the reverse.
// Mobile gets more sections because that is where nearly every ad click lands.
//
// Enlargement is deliberately ALLOWED. Screenshots come back at whatever pixel ratio the renderer
// used, and normalizing to a fixed width keeps tile count, token cost and section numbering
// identical from page to page instead of varying with the device pixel ratio.
//
// Token cost per tile is roughly (w x h) / 750: a phone tile is ~1150, a desktop tile ~875. Both
// viewports together land near 14k, which is why the desktop half is affordable at all.
export const VIEWPORTS = {
  mobile: { width: 640, aspect: 2.1, maxTiles: 8 },
  desktop: { width: 1024, aspect: 0.625, maxTiles: 6 },
};

for (const v of Object.values(VIEWPORTS)) v.sectionHeight = Math.round(v.width * v.aspect);

export const VIEWPORT_KEYS = Object.keys(VIEWPORTS);
export const DEFAULT_VIEWPORT = "mobile";

/** The viewport a stored section number belongs to. Older rows predate the field and are mobile. */
export function normalizeViewport(v) {
  return VIEWPORT_KEYS.includes(v) ? v : DEFAULT_VIEWPORT;
}

// Exported so the surfaces that feed tiles to a model cap at the same number the tiler produces.
// Three independently-declared 6s used to sit in three files, which is how a raise here silently
// gets clipped somewhere else.
export const PAGE_SECTION_CAP = Math.max(...Object.values(VIEWPORTS).map((v) => v.maxTiles));

// The VIEWER's ceiling, which is not the model's. The model reads a handful of sections because
// images cost tokens; a person scrolling their own page has no such budget and a page cut off
// early reads as broken. This bound only exists so one absurdly long page can't produce a payload
// that takes longer to send than to read.
const VIEW_MAX_HEIGHT = 30000;

/**
 * Fetch a full-page screenshot and return it as ONE continuous image at that viewport's width.
 *
 * This is for the owner's eyes, not the model's. Tiles exist because a vision model needs the page
 * broken into legible, individually-addressable chunks; a person just wants to scroll their page.
 * Handing the viewer the same tiles made it a stack of stitched screenshots with seams, which is
 * why it was hard to read as a page at all.
 *
 * @returns {Promise<{ data, width, height, sectionHeight, truncated } | null>}
 */
export async function renderFullPage(url, viewport = DEFAULT_VIEWPORT, timeoutMs = 15000) {
  const vp = VIEWPORTS[normalizeViewport(viewport)];
  if (!url) return null;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 30 * 1024 * 1024) return null;
    const sharp = await loadSharp();
    if (!sharp) return null;

    const normalized = await sharp(buf).resize({ width: vp.width }).png().toBuffer();
    const meta = await sharp(normalized).metadata();
    const width = meta.width || vp.width;
    const fullHeight = meta.height || 0;
    if (!fullHeight) return null;

    const height = Math.min(fullHeight, VIEW_MAX_HEIGHT);
    const out = await sharp(normalized)
      .extract({ left: 0, top: 0, width, height })
      .jpeg({ quality: 78 })
      .toBuffer();

    return { data: new Uint8Array(out), width, height, sectionHeight: vp.sectionHeight, truncated: fullHeight > height };
  } catch (err) {
    console.warn("[preview] full-page render failed:", String(url).slice(0, 80), err.message);
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Fetch a full-page screenshot URL and slice it into ordered top-to-bottom JPEG tiles, each one
 * screen of the given viewport.
 * Returns { tiles: Uint8Array[], truncated } or null on any failure. Best-effort.
 */
export async function tileFullPageScreenshot(url, viewport = DEFAULT_VIEWPORT, timeoutMs = 15000) {
  const vp = VIEWPORTS[normalizeViewport(viewport)];
  if (!url) return null;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 30 * 1024 * 1024) return null;
    const sharp = await loadSharp();
    if (!sharp) return null;

    // Normalize to a fixed width first so tile heights are predictable, then slice.
    const normalized = await sharp(buf)
      .resize({ width: vp.width })
      .png()
      .toBuffer();
    const meta = await sharp(normalized).metadata();
    const width = meta.width || vp.width;
    const height = meta.height || 0;
    if (!height) return null;

    const tiles = [];
    for (let top = 0; top < height && tiles.length < vp.maxTiles; top += vp.sectionHeight) {
      const h = Math.min(vp.sectionHeight, height - top);
      const tile = await sharp(normalized)
        .extract({ left: 0, top, width, height: h })
        .jpeg({ quality: 80 })
        .toBuffer();
      tiles.push(new Uint8Array(tile));
    }
    return { tiles, truncated: height > vp.maxTiles * vp.sectionHeight };
  } catch (err) {
    console.warn("[analyzer] screenshot tiling failed:", String(url).slice(0, 80), err.message);
    return null;
  } finally {
    clearTimeout(t);
  }
}
