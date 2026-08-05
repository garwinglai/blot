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
export function researchDragData(id, url, name) {
  return JSON.stringify({ source: "research", id, fetchUrl: mediaProxy(url), name: name || "reference" });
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
