/**
 * resolveBrandLogoUrl — the advertiser's own logo ARTWORK, for the image model.
 *
 * ## Why this exists (issue #8)
 *
 * A replicated reference ad came back still wearing the reference brand's logo.
 * `buildReplicationInstruction` had told the model to "leave out the reference's
 * logo and write the brand name as the user's own", which is an instruction it
 * cannot follow: nothing ever sent it the user's mark. A diffusion model cannot
 * draw a logo it has never seen, so it kept the only one in the frame.
 *
 * The logo was known the whole time — `assets` carries `is_logo` rows and the
 * brand kit exposes `logo_url` — and no generation path passed it along.
 *
 * ## ⚠️ Why this does NOT read brandKit.logo_url
 *
 * Two of the three brand-kit builders define it as:
 *
 *     logo_url: findLogoUrl(assets) || branding.homepage_screenshot_url || null
 *
 * A homepage SCREENSHOT is not a logo. Handing one to the image model captioned
 * "this is the advertiser's mark" is worse than the bug it replaces: instead of a
 * competitor's logo you get a shrunken picture of a web page stamped on the ad. So
 * this resolves the logo asset explicitly and returns null when there isn't one,
 * rather than silently accepting a stand-in.
 *
 * Fresh URL, not the stored one: `assets.source_url` can be an expired signed
 * storage URL, and Fal fetches the URL server-side. resolveAssetUrls re-signs from
 * `storage_path`, so we go through it rather than trusting what's on the row.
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
 * ⚠️ Why this is separate from the URL: dogfooding 2026-08-11, Blot offered the Blot
 * logo as the anchor image for a SaaS ad and then passed it as the product. The image
 * model did what it is told to do with a product reference — built packaging around it,
 * and the finished ad was a cardboard box full of cables for a software subscription.
 * `generate_ad`'s own description already says never pass a logo here; the description
 * was not enough, so the caller can now check.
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
