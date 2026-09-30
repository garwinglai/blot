/**
 * Creatives the owner shared in this conversation, as the vision read classified them.
 *
 * A finished ad already argues an angle, so the strategy should build that angle around
 * it rather than assign it one. A raw photo is material for a generated ad. Research
 * references (ads dragged in from the Ad Library) have no library row and are listed
 * by position only. The images themselves reach the model separately. Pure.
 */
function kindOf(image) {
  if (image?.is_video || image?.image_kind === "video") return "video_ad";
  if (image?.ad_ready || image?.image_kind === "finished_ad") return "finished_ad";
  return image?.image_kind || "photo";
}

export function buildCreativesSection({ sharedImages = [], referenceUrls = [] } = {}) {
  const shared = (Array.isArray(sharedImages) ? sharedImages : [])
    .filter((i) => i?.asset_id)
    .map((i) => ({
      asset_id: i.asset_id,
      kind: kindOf(i),
      shows: i.depicts || null,
      argues: i.leads_with || null,
      // Who calls it what, and where to show it: the owner names it with # and the count
      // check shows it back to them as a thumbnail.
      name: i.name || null,
      url: i.url || null,
      // What a finished ad of theirs is testing, read from the picture (describeProvidedImages
      // v2), so it pools with Blot's own ads once it runs.
      angle_strategy: i.angle_strategy || null,
      tags: i.picture || i.hook_type || i.offer ? { picture: i.picture || null, hook_type: i.hook_type || null, offer: i.offer || null, speaks_to: null } : null,
      words: i.headline_text || null,
      dated_claims: i.dated_claims || null,
    }));
  const references = (Array.isArray(referenceUrls) ? referenceUrls : [])
    .filter(Boolean)
    // The url is kept so the picture matchup can show the owner which reference it read.
    .map((url, index) => ({ reference_index: index, kind: "reference_ad", url: typeof url === "string" ? url : null }));

  return {
    shared,
    references,
    finished_ads: shared.filter((s) => s.kind === "finished_ad" || s.kind === "video_ad").length,
  };
}
