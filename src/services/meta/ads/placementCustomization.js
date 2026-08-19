/**
 * Placement asset customization for fixed (single-image) creatives.
 *
 * We generate three aspect ratios per ad — 1:1 (square), 4:5 (portrait feed),
 * and 9:16 (full-screen vertical) — but the default fixed push only ships the
 * 1:1 and lets Meta auto-crop it for Stories/Reels (which looks bad and
 * underperforms). This module maps each ratio onto the Meta surface it was made
 * for, so Meta serves the right crop per placement while the ad set keeps
 * Advantage+ automatic placements.
 *
 * Mechanism (Meta Marketing API): a single-image creative built from an
 * `asset_feed_spec` that carries the ad's copy and one CTA plus
 * `asset_customization_rules[]`. Each rule pairs a
 * `customization_spec` (publisher_platforms + positions) with an `image_label`
 * pointing at a labelled image.
 * @see https://developers.facebook.com/docs/marketing-api/dynamic-creative/placement-asset-customization/
 *
 * COVERAGE CONTRACT: `is_default` is multi-language-only, so for placement
 * customization the rules must collectively cover EVERY placement the ad set
 * delivers on. The three groups below are built so their union spans the full
 * Advantage+ surface, and every group falls back to the primary (1:1) image —
 * so coverage is complete by construction even when a variant is missing.
 *
 * NOTE: the exact placement enumeration can only be live-validated once the Meta
 * app is out of Development mode (createCreative is blocked there, subcode
 * 1885183). The groups are a single editable constant for that reason.
 *
 * Pure + dependency-free so tests, the push flow, and any future preview can
 * share one source of truth.
 */

import { getPlacementGroup } from "@/lib/ads/creative/placementGroups";
import { textAssets } from "./textRotation";

/**
 * Ratio → Meta placement groups, derived from the shared canonical definition
 * ([src/lib/ads/creative/placementGroups.js]) so the push and the preview map
 * placements identically. Legacy keys (vertical/feed/square) are kept here as a
 * back-compat view — the surface objects ARE the shared ones, so the union
 * still spans the full Advantage+ surface and rule identity is stable.
 *
 * - vertical (9:16): Stories + Reels across Facebook and Instagram.
 * - feed (4:5):      The primary in-feed surfaces (portrait renders tallest here).
 * - square (1:1):    Everything else — marketplace, search, right column,
 *                    in-stream, Audience Network, Messenger. Also the catch-all
 *                    fallback image for any group whose variant is absent.
 */
export const PLACEMENT_GROUPS = {
  vertical: getPlacementGroup("stories_reels").surfaces,
  feed: getPlacementGroup("feed").surfaces,
  square: getPlacementGroup("other").surfaces,
};

// Which ratio each group prefers, in fallback order. Every chain ends at "1:1"
// (the primary, always present once any variant exists) so a group never lacks
// an image. Sourced from the same canonical groups.
const GROUP_RATIO_PREFERENCE = {
  vertical: getPlacementGroup("stories_reels").ratioPreference,
  feed: getPlacementGroup("feed").ratioPreference,
  square: getPlacementGroup("other").ratioPreference,
};

/**
 * Pull the resolvable image URL for a ratio from a variant map.
 * Variant entries look like { asset_id, width, height, image_url }.
 *
 * TODO(durable-hashes): this multi-ratio path still uses transient variant URLs and is the one
 * remaining spot not covered by Option B (ensureMetaImageHashes only hashes the main image_url).
 * When multi-ratio placement customization ships, upload each variant + cache a per-ratio hash
 * (e.g. metadata.asset_variants[ratio].image_hash) and prefer it here, same as the main image.
 */
function variantUrl(variants, ratio) {
  const v = variants?.[ratio];
  const url = typeof v?.image_url === "string" ? v.image_url.trim() : "";
  return url || null;
}

/**
 * Resolve the best available image URL for a group, walking its preference
 * chain. Falls back to `primaryUrl` so a group always gets an image.
 */
function resolveGroupUrl(variants, group, primaryUrl) {
  for (const ratio of GROUP_RATIO_PREFERENCE[group]) {
    const url = variantUrl(variants, ratio);
    if (url) return url;
  }
  return primaryUrl;
}

/**
 * How many distinct ratio URLs the variant map actually carries. Used to decide
 * whether placement customization is worth it (need ≥2 distinct images — one
 * image across all placements is just the existing single-image path).
 */
export function distinctVariantUrlCount(variants) {
  const urls = new Set();
  for (const ratio of ["1:1", "4:5", "9:16"]) {
    const url = variantUrl(variants, ratio);
    if (url) urls.add(url);
  }
  return urls.size;
}

/**
 * Build the placement-customized creative spec for one fixed ad.
 *
 * Returns `null` (caller falls back to the single-image `object_story_spec`
 * path) when there aren't ≥2 distinct ratio images to map, OR when no Instagram
 * identity is available — the rules name instagram_positions and Meta rejects
 * those without an IG account (subcode 1772103).
 *
 * @param {Object} params
 * @param {Object} params.variants    metadata.asset_variants: { "1:1": {image_url,...}, "4:5": {...}, "9:16": {...} }
 * @param {string} params.pageId      Facebook Page id (required)
 * @param {string} [params.instagramUserId] Instagram account id. REQUIRED in
 *   practice whenever the rules name instagram_positions — Meta rejects the
 *   creative with subcode 1772103 ("Instagram Account Is Missing") otherwise,
 *   because explicit per-placement IG rules don't fall back to the Page identity.
 * @param {string|string[]} params.message  Primary text. An array is accepted but
 *   only its FIRST entry ships — see the rotation note below.
 * @param {string|string[]} params.headline Headline, same rule.
 * @param {string|string[]} [params.description] Optional supporting line
 * @param {string} params.linkUrl     Destination URL (with UTMs already appended)
 * @param {string} params.ctaType     Meta CTA enum (SHOP_NOW, LEARN_MORE, ...)
 * @returns {{ objectStorySpec: Object, assetFeedSpec: Object } | null}
 */
export function buildPlacementCustomizedSpec({
  variants,
  pageId,
  instagramUserId,
  message,
  headline,
  description,
  linkUrl,
  ctaType,
}) {
  if (!pageId || !variants || typeof variants !== "object") return null;
  if (distinctVariantUrlCount(variants) < 2) return null;
  // The rules name instagram_positions, which Meta won't accept without an IG
  // identity (subcode 1772103). With no IG account to address, there's nothing
  // to customize for IG — degrade to the single-image path (which serves IG via
  // the page-backed identity under auto-placements). Link an IG account to the
  // Page to unlock per-placement IG crops.
  if (!instagramUserId) return null;

  const primaryUrl = variantUrl(variants, "1:1") || variantUrl(variants, "4:5") || variantUrl(variants, "9:16");
  if (!primaryUrl) return null;

  // Resolve one URL per group, then dedupe into a labelled image set so two
  // groups that land on the same URL share a single image entry.
  const groups = ["vertical", "feed", "square"];
  const labelByUrl = {};
  const images = [];
  const rules = [];

  groups.forEach((group, i) => {
    const url = resolveGroupUrl(variants, group, primaryUrl);
    if (!labelByUrl[url]) {
      const name = `img_${images.length}`;
      labelByUrl[url] = name;
      images.push({ url, adlabels: [{ name }] });
    }
    rules.push({
      customization_spec: PLACEMENT_GROUPS[group],
      image_label: { name: labelByUrl[url] },
      priority: i,
    });
  });

  /**
   * ⚠️ EXACTLY ONE BODY AND ONE TITLE, AND THAT IS WHAT MAKES THIS PATH LEGAL.
   * An asset_feed_spec reaches an ordinary ad set fine — this module has shipped
   * one to every multi-ratio ad for months. The moment it carries a SECOND body
   * or title it becomes a Dynamic Creative ad, and Meta rejects it outright:
   * "Cannot Create Dynamic Creative ad In Non-Dynamic Creative Ad Set". That
   * failed a real launch on 2026-08-19 when multi-wording started passing arrays
   * through here.
   *
   * Truncating rather than refusing is deliberate: this function's job is the
   * per-placement CROP, and an ad with three ratios must still ship if something
   * upstream hands it three wordings. The lead wording is the one the owner
   * approved, so it is the one that goes.
   */
  const assetFeedSpec = {
    images,
    bodies: textAssets(message).slice(0, 1),
    titles: textAssets(headline).slice(0, 1),
    link_urls: [{ website_url: linkUrl }],
    call_to_action_types: [ctaType],
    ad_formats: ["SINGLE_IMAGE"],
    asset_customization_rules: rules,
  };
  const descriptions = textAssets(description).slice(0, 1);
  if (descriptions.length) assetFeedSpec.descriptions = descriptions;

  // Placement customization rides on asset_feed_spec; the object_story_spec is
  // minimal (page only), exactly like the DCO path. instagram_user_id is set
  // when known so IG placements have an identity (Meta requires it once the
  // rules name instagram_positions — see param doc above).
  const objectStorySpec = { page_id: pageId };
  if (instagramUserId) objectStorySpec.instagram_user_id = instagramUserId;
  return { objectStorySpec, assetFeedSpec };
}
