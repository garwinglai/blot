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
    }));
  const references = (Array.isArray(referenceUrls) ? referenceUrls : [])
    .filter(Boolean)
    .map((_, index) => ({ reference_index: index, kind: "reference_ad" }));

  return {
    shared,
    references,
    finished_ads: shared.filter((s) => s.kind === "finished_ad" || s.kind === "video_ad").length,
  };
}
