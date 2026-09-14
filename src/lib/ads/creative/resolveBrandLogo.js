/**
 * resolveBrandLogoUrl — the advertiser's own logo ARTWORK, for the image model.
 *
 * A diffusion model cannot draw a logo it has never seen — a replicated ad needs
 * this passed in explicitly, or it keeps whatever logo is already in the
 * reference frame.
 *
 * ⚠️ Does NOT read brandKit.logo_url. Two of the three brand-kit builders fall
 * back to `branding.homepage_screenshot_url` when there is no logo asset, and a
 * homepage screenshot captioned "this is the advertiser's mark" is worse than no
 * logo at all. This resolves the logo asset explicitly and returns null when
 * there isn't one.
 *
 * ⚠️ Fresh URL, not the stored one. `assets.source_url` can be an expired signed
 * storage URL, and Fal fetches the URL server-side. resolveAssetUrls re-signs
 * from `storage_path`, so callers go through it rather than trusting the row.
 */

import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";

/**
 * @param {Object} supabase
 * @param {string} userId
 * @returns {Promise<string|null>} a fetchable logo URL, or null when the
 *          advertiser has no logo on file. Never a screenshot, never a guess.
 */
/**
 * The advertiser's logo ASSET ID, for telling "this is the mark" apart from
 * "this is the product".
 *
 * ⚠️ Separate from the URL so a caller can check before passing an image as a
 * product reference. Passed as a product, the image model builds packaging
 * around a logo — `generate_ad`'s own description already warns never to pass a
 * logo there, but a description alone does not stop it, so the caller can check.
 */
export async function resolveBrandLogoAssetId(supabase, userId) {
  if (!supabase || !userId) return null;
  try {
    const { data: rows } = await supabase
      .from("assets")
      .select("id, is_logo, asset_category, created_at")
      .eq("user_id", userId)
      .or("is_logo.eq.true,asset_category.eq.logo")
      .order("created_at", { ascending: false })
      .limit(1);
    return rows?.[0]?.id || null;
  } catch (err) {
    console.warn("[resolveBrandLogoAssetId] failed:", err?.message);
    return null;
  }
}

export async function resolveBrandLogoUrl(supabase, userId) {
  if (!supabase || !userId) return null;
  try {
    const id = await resolveBrandLogoAssetId(supabase, userId);
    if (!id) return null;

    const byId = await resolveAssetUrls(supabase, userId, [id]);
    return byId?.[id] || null;
  } catch (err) {
    // Best-effort by contract. A logo we can't resolve must degrade to "no logo"
    // and let the instruction drop its logo clause — never block a generation the
    // owner is waiting on, and never fail loudly over branding.
    console.warn("[resolveBrandLogoUrl] failed:", err?.message);
    return null;
  }
}
