import { aiMediaDisclosure } from "./aiMediaDisclosure";

/**
 * Which of the ads a push just created need Meta's AI-media box ticked.
 *
 * Meta has no Marketing API field for that box (see aiMediaDisclosure.js), so
 * the push cannot set it. The next best thing is to hand the owner the exact ad
 * NAMES to look for, at the moment they cross into Ads Manager — a list they can
 * match against rows on screen, rather than "some of these ads".
 *
 * Names, not Meta ad ids: one ad fanned into several ad sets is several Meta ads
 * sharing one name, and the answer is the same for all of them. Ticking every
 * row that carries the name is the right action, and reading the same name back
 * three times is not.
 *
 * Pure.
 */

/** Every asset id whose picture rides one launch row (pushRows) (carousel: all cards). */
export function assetIdsForGeneratedAd(generatedAd) {
  const m = generatedAd?.metadata || {};
  const cards = Array.isArray(m.cards) ? m.cards : [];
  if (cards.length) return cards.map((c) => c?.asset_id).filter(Boolean);
  return m.asset_id ? [m.asset_id] : [];
}

/**
 * @param {{ createdAds?: Array<{name?:string, metaAdId?:string, generatedAdId?:string, mediaAdIds?:string[]}>,
 *           generatedAdsById?: Record<string, object>, assetsById?: Record<string, object> }} p
 * @returns {{ ads: Array<{ name: string, ids: string[] }>, total: number }}
 *   `ads` need the box, each with the Meta ad ids that carry that name so the UI
 *   can deep-link straight to them. `total` is how many distinct ads launched, so
 *   the caller can say "2 of 3".
 */
export function adsNeedingAiLabel({ createdAds = [], generatedAdsById = {}, assetsById = {} } = {}) {
  const byName = new Map();

  for (const created of createdAds || []) {
    const name = typeof created?.name === "string" ? created.name.trim() : "";
    if (!name) continue;

    // Same name, another ad set: one more Meta ad to tick, not another answer.
    if (byName.has(name)) {
      if (created.metaAdId) byName.get(name).ids.push(created.metaAdId);
      continue;
    }

    const assetIds = (created.mediaAdIds?.length ? created.mediaAdIds : [created.generatedAdId])
      .filter(Boolean)
      .flatMap((id) => assetIdsForGeneratedAd(generatedAdsById[id]));
    const assets = assetIds.map((id) => assetsById[id]).filter(Boolean);

    // ⚠️ Doubt resolves toward disclosing — aiMediaDisclosure owns that call.
    const { discloses } = aiMediaDisclosure({ assets, unknownCount: assetIds.length - assets.length });
    byName.set(name, { name, ids: created.metaAdId ? [created.metaAdId] : [], discloses });
  }

  return {
    ads: [...byName.values()].filter((a) => a.discloses).map(({ name, ids }) => ({ name, ids })),
    total: byName.size,
  };
}
