/**
 * Reference ads the user dragged in from Research, collected across the WHOLE
 * conversation — newest share first.
 *
 * A reference ad is deliberately not a library asset: /api/chat/reference-upload
 * stores the bytes and hands back a durable signed url WITHOUT an `assets` row,
 * so a competitor's creative never lands in the user's Assets panel. The cost of
 * that decision is that a reference has no id the model can name, which is why
 * every consumer resolves it SERVER-SIDE from `metadata.reference_image_urls` —
 * the composer's durable role tag, persisted on each user message by
 * /api/chat/stream.
 *
 * Two consumers, one collector:
 *   - resolveReplicationImages (the chat replicate_ad path) takes the first one.
 *   - build_campaign binds them onto ad boxes for the one-shot campaign build.
 *
 * Pure — no IO.
 */

import { storagePathKey } from "./imageAnnotations";

/**
 * @param {Object} args
 * @param {Array} [args.history] — prior messages (needs role + metadata)
 * @param {string[]} [args.referenceImageUrls] — this turn's flagged reference ads
 * @returns {string[]} durable reference urls, newest first, deduped by storage path
 */
export function collectReferenceImageUrls({ history = [], referenceImageUrls = [] } = {}) {
  const out = [];
  // Dedup by storage PATH, not the raw string: the same reference re-signed on a
  // later turn is the same image, and a duplicate would consume an extra slot
  // when build_campaign hands references out to ad boxes in order.
  const seen = new Set();
  const push = (url) => {
    if (!url) return;
    const key = storagePathKey(url);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(url);
  };

  // This turn's drops lead — the most recent intent wins.
  (referenceImageUrls || []).forEach(push);
  for (let i = (history?.length || 0) - 1; i >= 0; i--) {
    const msg = history[i];
    if (msg?.role !== "user") continue;
    const flagged = msg?.metadata?.reference_image_urls;
    if (Array.isArray(flagged)) flagged.forEach(push);
  }
  return out;
}
