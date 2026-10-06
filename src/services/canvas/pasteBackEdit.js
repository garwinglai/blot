/**
 * pasteBackEdit — the brush's guarantee. After the model edits a brushed area,
 * take from its result only what belongs to that edit (see pasteMask) and put it
 * on the ORIGINAL, at the original's size. Every other pixel is the original's.
 *
 * The pasted picture is saved to OUR storage ({userId}/canvas-edits/), not
 * Fal's: Fal uploads dropped about half the time in testing, and a drop here
 * would silently lose the guarantee. It's durable too, where a Fal link expires.
 *
 * Returns { url, coverage } or null. Null means "use the model's result as is":
 * a missing image library, a host we won't fetch, a result whose shape doesn't
 * match. Degrading to today's behaviour beats failing an edit the user paid for.
 */

import { loadSharp } from "@/services/assets/loadSharp";
import { buildPasteRegion, seamlessPaste } from "@/lib/ads/creative/pasteMask";

// The server fetches these two images itself, so only from where they can
// legitimately live: our storage or Fal's. Anything else is skipped, never
// fetched (the URL comes from the request body).
function allowedHost(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname.endsWith(".supabase.co") || u.hostname === "fal.media" || u.hostname.endsWith(".fal.media"));
  } catch {
    return false;
  }
}

// A dropped download would silently lose the guarantee. Fal's CDN drops
// sockets often enough in testing that three tries weren't always enough.
async function withRetry(fn, tries = 5) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries || e?.message === "host not allowed") throw e;
      await new Promise((r) => setTimeout(r, 500 * i));
    }
  }
}

async function fetchBuffer(url) {
  if (!allowedHost(url)) throw new Error("host not allowed");
  return withRetry(async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`fetch ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  });
}

// The brush mask arrives as a PNG data URL drawn by the browser. Decoded here,
// never fetched.
function maskBuffer(dataUrl) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || "");
  return m ? Buffer.from(m[1], "base64") : null;
}

const SIGNED_URL_TTL_SECONDS = 31_536_000; // 1 year, same as other generated images

async function store(supabase, userId, png) {
  const path = `${userId}/canvas-edits/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
  await withRetry(async () => {
    const { error } = await supabase.storage.from("assets").upload(path, png, { contentType: "image/png", upsert: true });
    if (error) throw new Error(error.message);
  });
  const { data, error } = await supabase.storage.from("assets").createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) throw new Error(error?.message || "sign failed");
  return data.signedUrl;
}

export async function pasteBackEdit({ supabase, userId, sourceUrl, resultUrl, maskDataUrl }) {
  try {
    const sharp = await loadSharp();
    const maskBuf = maskBuffer(maskDataUrl);
    if (!sharp || !maskBuf || !supabase || !userId) return null;

    const [srcBuf, resBuf] = await Promise.all([fetchBuffer(sourceUrl), fetchBuffer(resultUrl)]);
    const { data: orig, info } = await sharp(srcBuf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width, height } = info;

    // A result at a different SHAPE isn't the same picture laid over the
    // original (the model changed the framing), so pasting it would distort it.
    // A different SIZE at the same shape is normal: the model returns ~1MP.
    const resMeta = await sharp(resBuf).metadata();
    if (Math.abs(resMeta.width / resMeta.height - width / height) > 0.02) return null;

    const [result, markGrey] = await Promise.all([
      sharp(resBuf).resize(width, height, { fit: "fill" }).ensureAlpha().raw().toBuffer(),
      sharp(maskBuf).resize(width, height, { fit: "fill" }).greyscale().raw().toBuffer(),
    ]);
    const mark = new Uint8Array(width * height);
    for (let p = 0; p < mark.length; p++) mark[p] = markGrey[p] > 127 ? 1 : 0;

    const { region, coverage } = buildPasteRegion({ orig, result, mark, width, height, channels: 4 });
    const out = seamlessPaste(orig, result, region, width, height, 4);
    const png = await sharp(Buffer.from(out), { raw: { width, height, channels: 4 } }).png().toBuffer();
    const url = await store(supabase, userId, png);
    return { url, coverage };
  } catch (e) {
    console.warn("[pasteBackEdit] skipped, using the model's result:", e?.message);
    return null;
  }
}
