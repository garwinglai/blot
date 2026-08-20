/**
 * Whether an ad's pictures were made or edited by AI, for Meta's disclosure box.
 *
 * Ads Manager carries a checkbox on the ad — "Ad includes media created or
 * edited with AI" — and ticking it may add an AI info label. Meta also detects
 * some of this itself (its own generative features, and third-party tools that
 * leave C2PA metadata), but the box is the advertiser's own declaration and it
 * is the one that covers everything else.
 *
 * ⚠️ META DOES NOT EXPOSE THIS IN THE MARKETING API. Probed against a live ad
 * account on 2026-08-19 across v21, v23 and v24: no such field on AdCreative or
 * on Ad under ~45 plausible names, none of the 82 `creative_features_spec`
 * entries is it (those are Meta's OWN generative enhancements, which trigger the
 * label automatically), and `creative_sourcing_spec` accepts exactly one key,
 * `destination_screenshot_spec`. So the push cannot tick it. Blot's job is to
 * know the answer for every ad and say so plainly, so ticking it in Ads Manager
 * is mechanical rather than a judgement call — and so the day Meta ships the
 * field, the value is already here.
 *
 * ## The test is the ASSET's provenance, not how the ad was built
 *
 * Every picture Blot renders is saved with the exact prompt it was made from
 * (`assets.generation_prompt`), and so is every canvas AI edit. A photo the
 * owner uploaded has none. That makes provenance a property of the FILE, which
 * is what the declaration is actually about — and it stays right when the owner
 * picks an image out of their library by hand, which a rule reading the build
 * mode would get wrong.
 *
 * ⚠️ ONE THING IT CANNOT SEE: an image the owner made with AI somewhere else and
 * uploaded as their own. Nothing in Blot records that, so it reads as their
 * photo. Meta's own detection may still catch it. The disclosure line says who
 * the answer is about rather than claiming to know everything about the file.
 *
 * Pure. Takes the assets, returns the answer.
 */

/**
 * @param {{ assets?: Array<{ generation_prompt?: string|null }|null>, unknownCount?: number }} p
 *   `assets` — every asset backing this ad's media (one for a single image, one
 *   per card for a carousel). `unknownCount` — assets we could not look up.
 * @returns {{ discloses: boolean, certain: boolean, reason: string }}
 */
export function aiMediaDisclosure({ assets = [], unknownCount = 0 } = {}) {
  const known = (Array.isArray(assets) ? assets : []).filter(Boolean);
  const made = known.filter((a) => typeof a?.generation_prompt === "string" && a.generation_prompt.trim());

  if (made.length > 0) {
    const all = made.length === known.length;
    return {
      discloses: true,
      certain: true,
      reason: known.length > 1 && !all
        ? `${made.length} of this ad's ${known.length} pictures were made by Blot, so the ad includes AI media.`
        : "Blot made this ad's picture, so the ad includes AI media.",
    };
  }

  // ⚠️ WHEN IN DOUBT, DISCLOSE. An AI label the ad did not need costs nothing.
  // A missing declaration is a policy problem, and it is the owner's account
  // that carries it.
  if (unknownCount > 0 || known.length === 0) {
    return {
      discloses: true,
      certain: false,
      reason: "Blot can't confirm where this ad's picture came from, so treat it as AI media.",
    };
  }

  return {
    discloses: false,
    certain: true,
    reason: known.length > 1
      ? "Every picture on this ad is your own, used as it was, so nothing here was made with AI."
      : "This is your own picture, used as it was, so nothing here was made with AI.",
  };
}

/**
 * The same answer for one draft creative, given the account's assets by id.
 *
 * A carousel is judged on ALL its cards: one AI-made card makes the AD include
 * AI media, which is what Meta's checkbox asks.
 */
export function disclosureForCreative(creative, assetsById = {}) {
  const ids = creative?.media_type === "carousel" && Array.isArray(creative?.cards)
    ? creative.cards.map((c) => c?.asset_id).filter(Boolean)
    : [creative?.asset_id].filter(Boolean);
  const assets = ids.map((id) => assetsById[id]).filter(Boolean);
  return aiMediaDisclosure({ assets, unknownCount: ids.length - assets.length });
}
