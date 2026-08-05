/**
 * Work out, server-side, which shared image is the REFERENCE AD to replicate and
 * which are the user's OWN elements to feature — or report honestly that it
 * can't tell.
 *
 * Why this exists: replicate_ad needs two roles filled, and by the time the user
 * answers "exact" the roles are a turn old. Making the model retype ~200-char
 * signed URLs is the pattern that used to 400 whole turns, and picking "the most
 * recent image" is worse than useless here — there are always two images, and
 * a most-recent rule reliably grabs the reference and hands it back as the
 * product.
 *
 * Signals, in order of trust:
 *   1. metadata.reference_image_urls — the composer FLAGGED this url as a
 *      competitor ad dragged in from Research. Authoritative; nothing else is
 *      needed. Persisted per message, so it survives any number of turns.
 *   2. @-mentioned products — a catalog product is unambiguously the user's own
 *      thing, so it is always an ELEMENT and never the reference.
 *   3. Everything else (#-mentioned assets, plain file drops) — role UNKNOWN.
 *
 * When signal 1 is absent and more than one candidate remains, we do NOT guess.
 * The caller surfaces the labelled candidates and Blot asks which is which. A
 * wrong guess here spends a paid image generation and produces an ad built
 * around a competitor's product, which is worse than one extra question.
 */

import { collectReferenceImageUrls } from "@/lib/ai/shared/referenceImages";

/** Newest-first walk of user messages, so the most recent share wins. */
function userMessagesNewestFirst(history) {
  const out = [];
  for (let i = (history?.length || 0) - 1; i >= 0; i--) {
    const m = history[i];
    if (m?.role === "user") out.push(m);
  }
  return out;
}

/**
 * @param {Object} args
 * @param {Array} [args.history] — prior messages (needs role + metadata)
 * @param {string[]} [args.imageUrls] — urls attached to THIS turn
 * @param {string[]} [args.referenceImageUrls] — this turn's flagged reference ads
 * @param {Array<{url: string, label?: string}>} [args.productImages] — resolved
 *        @-mentioned product images (current turn or history)
 * @returns {{
 *   reference: string|null,
 *   elements: string[],
 *   ambiguous: boolean,
 *   candidates: Array<{url: string, label: string}>,
 * }}
 */
export function resolveReplicationImages({
  history = [],
  imageUrls = [],
  referenceImageUrls = [],
  productImages = [],
} = {}) {
  // ── 1. A flagged reference wins outright, this turn first, then back through
  // history. Nothing else can claim the role. Shared with build_campaign, which
  // binds the SAME collected set onto ad boxes — one definition of "which images
  // are reference ads", so chat replication and campaign replication can't drift.
  const reference = collectReferenceImageUrls({ history, referenceImageUrls })[0] || null;

  // ── 2. Products are always elements.
  const productUrls = (productImages || []).map((p) => p?.url).filter(Boolean);

  // ── 3. Everything the user has shared, newest first, minus the reference.
  const sharedUrls = [];
  const seen = new Set();
  const pushShared = (url) => {
    if (!url || seen.has(url) || url === reference) return;
    seen.add(url);
    sharedUrls.push(url);
  };
  (imageUrls || []).forEach(pushShared);
  for (const msg of userMessagesNewestFirst(history)) {
    (msg?.metadata?.image_urls || []).forEach(pushShared);
  }

  if (reference) {
    // Roles are settled. Prefer the user's catalog products as the elements;
    // fall back to whatever else they shared (e.g. a #-mentioned asset).
    const elements = productUrls.length ? productUrls : sharedUrls;
    return { reference, elements, ambiguous: false, candidates: [] };
  }

  // No flagged reference. One lone shared image alongside a product is still
  // unambiguous — the product is theirs, so the other one is the reference.
  if (sharedUrls.length === 1 && productUrls.length > 0) {
    return { reference: sharedUrls[0], elements: productUrls, ambiguous: false, candidates: [] };
  }

  // Genuinely unclear: zero or several unlabelled images. Hand back labelled
  // candidates and let Blot ask rather than spend a generation on a coin flip.
  const candidates = [
    ...productUrls.map((url, i) => ({
      url,
      label: (productImages[i]?.label && `@${productImages[i].label} (your product)`) || "your product",
    })),
    ...sharedUrls.map((url, i) => ({ url, label: `image you shared (${i + 1} most recent)` })),
  ];
  return { reference: null, elements: [], ambiguous: true, candidates };
}
