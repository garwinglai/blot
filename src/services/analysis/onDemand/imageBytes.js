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

/**
 * The whole page as ONE continuous image, for a human to scroll.
 *
 * ⚠️ THE VIEWER MUST NOT BE SHOWN THE MODEL'S TILES. `maxTiles` is a TOKEN budget — 8 phone
 * screens — and a real page is far longer than that (Allbirds renders 640x20919, about 15 phone
 * screens). Handing the owner the tiled set would silently cut their page off two thirds of the way
 * down, and the one thing a page viewer must never do is hide part of the page.
 *
 * ⚠️ RENDERED AT EXACTLY VIEWPORTS.mobile.width, WHICH IS WHAT MAKES THE SECTION MAPPING EXACT.
 * A finding carries a section number produced by the tiler above; because both run at the same
 * width, section N begins at (N-1) * sectionHeight in this image, with no rounding to accumulate.
 * The client scales by (its rendered width / `width`) and scrolls there. Change the width here
 * without changing it there and every finding points at the wrong part of the page.
 *
 * Returns { image: Uint8Array, width, height, sectionHeight, truncated } or null. Best-effort.
 */
export async function renderFullPage(url, viewport = DEFAULT_VIEWPORT, timeoutMs = 20000) {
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
    const height = meta.height || 0;
    if (!height) return null;

    // A ceiling far above any real page, so it never bites in practice — it exists so a runaway
    // capture cannot try to allocate an unbounded image. Reported when it does bite, because a
    // silently cut page is exactly the failure this function exists to avoid.
    const capped = Math.min(height, FULL_PAGE_MAX_PX);
    const out = await sharp(normalized)
      .extract({ left: 0, top: 0, width: meta.width || vp.width, height: capped })
      .jpeg({ quality: 78 })
      .toBuffer();

    return {
      image: new Uint8Array(out),
      width: meta.width || vp.width,
      height: capped,
      sectionHeight: vp.sectionHeight,
      truncated: height > capped,
    };
  } catch (err) {
    console.warn("[analyzer] full-page render failed:", String(url).slice(0, 80), err.message);
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** ~22 phone screens. Above any real page; a guard against a runaway capture, not a page limit. */
const FULL_PAGE_MAX_PX = 30000;

/**
 * One section of a stored page render — the evidence for a single finding.
 *
 * ⚠️ A SECTION, NEVER A PIXEL BOX. A tighter crop around "the buy button" would look better and
 * point to the wrong place: vision models are unreliable at coordinates and reliable at "which of
 * these numbered images". The model was shown exactly this rectangle and called it section N, so
 * this hands back exactly what it was looking at when it wrote the finding. Anything cleverer is a
 * crop we invented and the model never saw.
 *
 * ⚠️ THE GEOMETRY IS THE CALLER'S, NOT RE-DERIVED. `sectionHeight` comes from the row alongside the
 * path (see pageShots), so it is the height the TILER used on the day of the read. Recomputing it
 * from VIEWPORTS here would silently repoint every stored finding the moment those numbers change.
 *
 * Returns { image: Uint8Array, width, height, top } or null. Best-effort.
 */
export async function cropSection(bytes, { section, sectionHeight, height }) {
  if (!bytes || !(section > 0) || !(sectionHeight > 0) || !(height > 0)) return null;
  const top = (section - 1) * sectionHeight;
  // The finding points past the end of the picture: a capture truncated at FULL_PAGE_MAX_PX, or a
  // section number the model overshot. No crop is the honest answer; a clamped one would show the
  // bottom of the page and claim it was section 12.
  if (top >= height) return null;
  try {
    const sharp = await loadSharp();
    if (!sharp) return null;
    const meta = await sharp(bytes).metadata();
    const h = Math.min(sectionHeight, height - top);
    const out = await sharp(bytes)
      .extract({ left: 0, top, width: meta.width, height: h })
      .jpeg({ quality: 82 })
      .toBuffer();
    return { image: new Uint8Array(out), width: meta.width, height: h, top };
  } catch (err) {
    console.warn("[analyzer] section crop failed:", err.message);
    return null;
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
