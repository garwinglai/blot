/**
 * Resolve the seed images a creative is built around — SERVER-SIDE, from what
 * the user has shared THIS conversation. Mirrors generate_remaining_creatives,
 * which never asks the LLM for image URLs.
 *
 * Why this exists: forcing the model to echo 200-char signed image URLs into a
 * tool call's JSON is fragile — it botches the giant opaque string and emits
 * invalid JSON, which the Anthropic API rejects ("tool_use.input: Input should
 * be an object"), killing the whole turn (a real, twice-hit dogfood bug). Every
 * URL the model would echo is already knowable server-side, so the model never
 * needs to reproduce one.
 *
 * Sources, recency-ordered, deduped by storage path (signed tokens rotate):
 *   1. Images the user uploaded this conversation (this turn + prior turns).
 *   2. @-mentioned products' catalog images (carry productId for grounding).
 *   3. #-mentioned library assets.
 */

import { resolveProductImages } from "@/lib/ai/shared/productImages";
import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";
import { storagePathKey } from "@/lib/ai/shared/imageAnnotations";

// nano-banana tops out at 8 references; generateOneCreative reserves one for a
// brand style anchor, so cap the user seeds below that to leave room.
const MAX_SEEDS = 6;

// Uploads the user dropped into chat: this turn's, then prior turns' (newest
// first), so the most recent intent leads the seed set.
function collectUploads(imageUrls, history) {
  const urls = [...(imageUrls || [])];
  for (let i = (history?.length || 0) - 1; i >= 0; i--) {
    const m = history[i];
    if (m?.role === "user" && Array.isArray(m?.metadata?.image_urls)) {
      urls.push(...m.metadata.image_urls);
    }
  }
  return urls.filter(Boolean).map((url) => ({ url, productId: null }));
}

export async function resolveCreativeSeedImages({
  supabase,
  userId,
  imageUrls = [],
  history = [],
  mentionScope = null,
}) {
  const seeds = collectUploads(imageUrls, history);

  // @-mentioned products → catalog image + productId (for generator grounding).
  const productIds = [
    ...(mentionScope?.current?.products || []),
    ...(mentionScope?.history?.products || []),
  ]
    .map((p) => p?.id)
    .filter(Boolean);
  if (productIds.length) {
    const byId = await resolveProductImages(supabase, userId, productIds);
    for (const id of productIds) {
      if (byId[id]) seeds.push({ url: byId[id], productId: id });
    }
  }

  // #-mentioned library assets.
  const assetIds = [
    ...(mentionScope?.current?.assets || []),
    ...(mentionScope?.history?.assets || []),
  ]
    .map((a) => a?.id)
    .filter(Boolean);
  if (assetIds.length) {
    const byId = await resolveAssetUrls(supabase, userId, assetIds);
    for (const id of assetIds) {
      if (byId[id]) seeds.push({ url: byId[id], productId: null });
    }
  }

  // Dedup by storage path, cap to the reference budget.
  const seen = new Set();
  const deduped = [];
  for (const s of seeds) {
    const k = storagePathKey(s.url);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    deduped.push(s);
    if (deduped.length >= MAX_SEEDS) break;
  }
  return deduped;
}
