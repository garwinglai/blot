/**
 * The brand face — a recurring AI presenter the owner has explicitly consented to.
 *
 * ## What "identity lock" actually is
 *
 * Not a fine-tune and not an embedding. Kling O1 takes `elements`, where each
 * element is ONE frontal image plus up to 3 more angles of the same subject,
 * addressed in the prompt as `@Element1`. Feeding the same element images on every
 * render is the entire mechanism by which the same person recurs across ads. So a
 * brand face is a small, ordinary set of saved images — which is why it can be
 * stored, shown, swapped and deleted like anything else in the library.
 *
 * ## Consent is a stored FACT, not an inference
 *
 * ⚠️ A face is single-use until the owner says to keep it. `consented_at` is a
 * timestamp rather than a boolean because "when did they agree" is the question
 * that matters if they ever ask, and because a missing key is then unambiguously
 * "never consented" instead of "false, or maybe unset". Revoking is deleting the
 * key: nothing to migrate, and the next render simply has no face to reuse.
 *
 * ## Why the marker is the STORAGE PATH
 *
 * Same reason as competitorReference: the obvious marker is a new `asset_category`,
 * and that fails on a CHECK constraint allowing only
 * logo/product/screenshot/hero/lifestyle/general. Widening it is a schema change.
 * The path is a real signal — presenter stills are the only thing written under
 * `<user>/brand-face/`, and the writer builds that path from the constant below, so
 * the writer and these predicates cannot drift apart.
 *
 * ## Why a presenter must never be a product photo
 *
 * ⚠️ Everything in `product_image_urls` is rendered AS the product. A presenter
 * still that leaked into that list would come back printed on a pet bed. These are
 * people, not merchandise, so every surface that binds an asset to an ad filters
 * them out through `excludeBrandFaces`, exactly as it does competitor creative.
 */

/** The one directory presenter stills are stored under. Shared with the writer. */
export const BRAND_FACE_DIR = "brand-face";

/** Where the pointer lives: business_profiles.campaign_defaults[BRAND_FACE_KEY]. */
export const BRAND_FACE_KEY = "brand_face";

/** Kling O1 takes a frontal image plus up to 3 further angles for one element. */
export const MAX_FACE_ANGLES = 3;

/** A `storage_path` LIKE pattern for filtering in SQL. */
export function brandFacePathPattern(userId) {
  return `${userId}/${BRAND_FACE_DIR}/%`;
}

/**
 * Is this asset a presenter still?
 *
 * Checks `storage_path` because that is the marker (see the header). Case-tolerant
 * for the same reason the competitor check is: a path assembled by hand somewhere
 * one day should not silently escape the filter.
 */
export function isBrandFace(asset) {
  const path = asset?.storage_path;
  if (typeof path !== "string") return false;
  return path.toLowerCase().includes(`/${BRAND_FACE_DIR}/`);
}

/** Drop presenter stills from a list of assets. */
export function excludeBrandFaces(assets) {
  return (Array.isArray(assets) ? assets : []).filter((a) => !isBrandFace(a));
}

/**
 * Read the consented brand face out of a business profile.
 *
 * FAILS CLOSED: anything malformed, or a record with no `consented_at`, reads as
 * "no brand face". An unconsented face must never be reused, so a half-written
 * record has to behave like an absent one rather than like a usable identity.
 *
 * @returns {{frontal_asset_id: string, angle_asset_ids: string[], consented_at: string}|null}
 */
export function readBrandFace(businessProfile) {
  const raw = businessProfile?.campaign_defaults?.[BRAND_FACE_KEY];
  if (!raw || typeof raw !== "object") return null;
  const frontal = typeof raw.frontal_asset_id === "string" ? raw.frontal_asset_id : "";
  const consentedAt = typeof raw.consented_at === "string" ? raw.consented_at : "";
  if (!frontal || !consentedAt) return null;
  const angles = (Array.isArray(raw.angle_asset_ids) ? raw.angle_asset_ids : [])
    .filter((id) => typeof id === "string" && id && id !== frontal)
    .slice(0, MAX_FACE_ANGLES);
  return { frontal_asset_id: frontal, angle_asset_ids: angles, consented_at: consentedAt };
}

/**
 * The `campaign_defaults` patch that records consent. Callers merge this into the
 * existing object — never replace it, or every other default is wiped.
 *
 * `consentedAt` is passed in rather than stamped here so the caller owns the clock
 * (and so this stays pure and testable).
 */
export function brandFacePatch({ frontalAssetId, angleAssetIds = [], consentedAt }) {
  if (!frontalAssetId) throw new Error("brandFacePatch needs the frontal asset id");
  if (!consentedAt) throw new Error("brandFacePatch needs the moment consent was given");
  return {
    [BRAND_FACE_KEY]: {
      frontal_asset_id: frontalAssetId,
      angle_asset_ids: (Array.isArray(angleAssetIds) ? angleAssetIds : [])
        .filter((id) => typeof id === "string" && id && id !== frontalAssetId)
        .slice(0, MAX_FACE_ANGLES),
      consented_at: consentedAt,
    },
  };
}

/** Revoking: the key goes away entirely. See the header on why. */
export function withoutBrandFace(campaignDefaults) {
  const next = { ...(campaignDefaults || {}) };
  delete next[BRAND_FACE_KEY];
  return next;
}
