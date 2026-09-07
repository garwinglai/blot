"use client";

import { useState, useCallback } from "react";

const META_CDN = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i;

// Route a Meta CDN url through our origin so ad blockers / privacy filters
// (which target *.cdninstagram.com / *.fbcdn.net) can't blank the creative.
// Non-Meta urls (our own Supabase signed urls, etc.) pass through untouched.
export function mediaProxy(url) {
  if (!url) return url;
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    return url;
  }
  if (!META_CDN.test(host)) return url;
  return `/api/research/image?url=${encodeURIComponent(url)}`;
}

// Encode a research card as a chat-input drop. Dragging a card into chat
// attaches its creative as a REFERENCE image only — it never lands in the user's
// assets or their saved research. Saving stays an explicit act (the bookmark on
// the card). The drop handler fetches via `fetchUrl` — our same-origin proxy, so
// neither CORS nor ad blockers can block the read — then stores the bytes via
// /api/chat/reference-upload, which mints a durable url with no library row
// (Meta CDN urls are signed + expiring, the raw url can't survive persistence).
/**
 * @param {string} previewUrl — what the composer's thumbnail draws WHILE the real
 *   file is being stored. The card is already showing this exact image, so it
 *   paints from cache and the row is never empty. Optional; falls back to the
 *   full-resolution url, which simply decodes a beat later.
 */
export function researchRefPayload(id, url, name, previewUrl = null) {
  const proxied = mediaProxy(url);
  return {
    source: "research",
    id,
    // ⚠️ THE RAW CDN URL, NOT THE PROXY PATH. The server fetches this itself now
    // (see /api/chat/reference-upload), and "/api/research/image?url=…" is a
    // relative path that means nothing outside the browser.
    sourceUrl: url,
    fetchUrl: proxied,
    previewUrl: mediaProxy(previewUrl) || proxied,
    name: name || "reference",
  };
}

/**
 * The same payload as a drag string.
 *
 * ⚠️ ONE BUILDER FOR BOTH ROUTES ON PURPOSE. Clicking a card and dragging one do
 * the same thing, and the composer reads the same fields from either — so the
 * shape has to be defined once. Two builders drift, and the symptom is a click
 * that silently attaches nothing while the drag still works.
 */
export function researchDragData(id, url, name) {
  return JSON.stringify(researchRefPayload(id, url, name));
}

/**
 * Which image a grid card should draw. Cards are ~250px squares, so they take
 * Meta's resized copy — the full-resolution original behind creative_image_url
 * is routinely 1-2 MB, and a page of them is tens of megabytes of download
 * before the panel looks finished.
 *
 * EXCEPT for a saved ad. Saving rehosts the creative into our own bucket
 * (creative_image_url becomes that durable url, the fbcdn one is parked on
 * creative_image_url_original) because Meta's urls are signed and expire. The
 * thumb url is not rehosted, so on a saved ad it is the one that goes dead —
 * the rehosted copy has to win there.
 *
 * Ads saved or researched before the thumb existed simply have no thumb url and
 * fall through to the original, exactly as before.
 */
export function cardImageUrl(ad) {
  if (!ad) return null;
  if (ad.creative_image_url_original) return ad.creative_image_url;
  return ad.creative_thumb_url || ad.creative_image_url || null;
}

// Cheapest path first: 0 = direct CDN url (no egress on us), 1 = our proxy (only
// the minority whose browser blocked the CDN pay this), 2 = give up. Pure so the
// escalation order is unit-testable without a DOM.
export function srcForStage(url, stage) {
  if (!url || stage >= 2) return null;
  return stage === 0 ? url : mediaProxy(url);
}

/**
 * Resolve a media src, escalating on each load error. Returns
 * { src, onError, failed } — wire onError to the <img>/<video>.
 */
export function useMediaSrc(url) {
  const [stage, setStage] = useState(0);
  const onError = useCallback(() => setStage((s) => Math.min(s + 1, 2)), []);
  return { src: srcForStage(url, stage), onError, failed: !url || stage >= 2 };
}
