/**
 * Build Brand Kit
 * Fetches business_profiles + branding + assets from Supabase and assembles
 * a canonical BrandKit object matching the schema.
 *
 * This is the single source of truth for brand data used by:
 *   - Chat tools (generate_ad, edit_image, consult_brand_context, etc.)
 *   - System prompt formatting (formatBrandContext)
 */

import { brandKitSchema } from "./schema";
import { getBusinessEconomics } from "@/lib/db/businessEconomics";
import { isProductAsset } from "./productAssets";

/**
 * Build a full BrandKit from Supabase for a given user.
 * @param {Object} supabase - Authenticated Supabase client
 * @param {string} userId - User ID (auth.users.id)
 * @returns {Promise<import("./schema").BrandKit|null>} Validated BrandKit or null if no profile
 */
export async function buildBrandKit(supabase, userId) {
  // 1. Fetch business profile (identity + analytics-cache fields).
  // Economics fields (aov_cents, aov_cents_override, profit_margin_percent)
  // live on business_economics now and are joined below.
  const { data: bp, error: bpError } = await supabase
    .from("business_profiles")
    .select("id, user_id, business_name, business_description, industry, target_audience, source_url, has_product_images, industry_benchmarks, benchmarks_fetched_at")
    .eq("user_id", userId)
    .order("last_scraped_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (bpError || !bp) {
    if (bpError?.code !== "PGRST116") {
      console.error("[buildBrandKit] business_profiles error:", bpError?.message);
    }
    return null;
  }

  // 2. Fetch branding + assets + economics in parallel
  // @deprecated since 5.0 — `learning_signals` selected for v4 backward
  // compat only. Computed L2 brand signals now come from product_learnings
  // aggregate via resolveBenchmarks; column slated for removal in v5.1.
  // See BLOT-V5-ARCHITECTURE.md §19.
  const [brandingResult, assetsResult, economics] = await Promise.all([
    supabase
      .from("branding")
      .select("id, brand_colors, typography_styles, brand_voice, visual_style_tags, value_props, tagline, tone_descriptors, photography_style, visual_profile, ad_guidance, scraped_pages, homepage_screenshot_url, words_to_avoid, learning_signals, pain_points, use_cases, brand_voice_examples, restricted_topics, brand_story, positioning_notes, key_materials")
      .eq("business_id", bp.id)
      .single(),
    supabase
      .from("assets")
      .select("id, file_name, file_type, mime_type, storage_path, source_url, is_logo, asset_category, description")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    getBusinessEconomics(supabase, userId),
  ]);

  const branding = brandingResult.data;
  const rawAssets = assetsResult.data || [];

  // Resolve accessible URLs for all assets (source_url or signed URL from storage_path)
  const assets = await resolveAssetUrls(rawAssets, supabase);

  if (brandingResult.error && brandingResult.error.code !== "PGRST116") {
    console.error("[buildBrandKit] branding error:", brandingResult.error.message);
  }
  if (assetsResult.error) {
    console.error("[buildBrandKit] assets error:", assetsResult.error.message);
  }

  // Economics: prefer override, then synced AOV from business_economics.
  const aovCents = economics?.aov_cents_override || economics?.aov_cents || null;
  const aovSource = economics?.aov_source || null;
  const aovSampleSize = economics?.aov_sample_size ?? null;
  const aovWindowDays = economics?.aov_window_days ?? null;
  const aovLastSyncedAt = economics?.aov_last_synced_at || null;
  const profitMarginPercent = economics?.profit_margin_percent != null ? Number(economics.profit_margin_percent) : null;
  const marginSource = economics?.margin_source || null;

  if (!branding) {
    // No branding record yet — return minimal kit from business profile only
    return brandKitSchema.parse({
      id: bp.id, // Use business profile id as fallback
      business_id: bp.id,
      business_name: bp.business_name,
      industry: bp.industry,

      business_description: bp.business_description,
      target_audience: bp.target_audience,
      website_url: bp.source_url,
      aov_cents: aovCents,
      aov_source: aovSource,
      aov_sample_size: aovSampleSize,
      aov_window_days: aovWindowDays,
      aov_last_synced_at: aovLastSyncedAt,
      profit_margin_percent: profitMarginPercent,
      margin_source: marginSource,
      industry_benchmarks: bp.industry_benchmarks || null,
      benchmarks_fetched_at: bp.benchmarks_fetched_at || null,
      assets,
      logo_url: findLogoUrl(assets),
      has_product_images: bp.has_product_images || hasProductImages(assets),
    });
  }

  // 3. Normalize colors — handle both flat array and grouped formats
  const colors = normalizeColors(branding.brand_colors);

  // 4. Assemble
  const raw = {
    id: branding.id,
    business_id: bp.id,
    business_name: bp.business_name,
    industry: bp.industry,
    business_description: bp.business_description,
    target_audience: bp.target_audience,
    website_url: bp.source_url,
    tagline: branding.tagline,
    aov_cents: aovCents,
    aov_source: aovSource,
    aov_sample_size: aovSampleSize,
    aov_window_days: aovWindowDays,
    aov_last_synced_at: aovLastSyncedAt,
    profit_margin_percent: profitMarginPercent,
    margin_source: marginSource,
    industry_benchmarks: bp.industry_benchmarks || null,
    benchmarks_fetched_at: bp.benchmarks_fetched_at || null,

    // Visual identity
    colors,
    typography: normalizeTypography(branding.typography_styles),
    visual_style_tags: branding.visual_style_tags || [],
    visual_profile: branding.visual_profile,
    photography_style: branding.photography_style,
    homepage_screenshot_url: branding.homepage_screenshot_url,

    // Voice & messaging
    brand_voice: (branding.brand_voice || []).filter(Boolean),
    tone_descriptors: (branding.tone_descriptors || []).filter(Boolean),
    value_props: (branding.value_props || []).filter(Boolean),
    words_to_avoid: (branding.words_to_avoid || []).filter(Boolean),

    // Strategy
    ad_guidance: branding.ad_guidance,

    // Extended brand context — feedstock for creative-phase prompts
    pain_points: branding.pain_points || null,
    use_cases: branding.use_cases || null,
    brand_voice_examples: (branding.brand_voice_examples || []).filter(Boolean),
    restricted_topics: branding.restricted_topics || null,
    brand_story: branding.brand_story || null,
    positioning_notes: branding.positioning_notes || null,
    key_materials: branding.key_materials || null,
    scraped_pages: branding.scraped_pages || null,

    // @deprecated since 5.0 — read for v4 backward compat only. v5 plan
    // generation reads computed L2 from product_learnings via
    // resolveBenchmarks. Column removal scheduled for v5.1. See
    // BLOT-V5-ARCHITECTURE.md §19.
    learning_signals: branding.learning_signals || null,

    // Assets
    assets,
    logo_url: findLogoUrl(assets) || branding.homepage_screenshot_url || null,
    has_product_images: bp.has_product_images || hasProductImages(assets),
  };

  return brandKitSchema.parse(raw);
}

/**
 * Build a BrandKit from a known branding ID (used by the generate route).
 * @param {Object} supabase - Authenticated Supabase client
 * @param {string} brandingId - branding.id
 * @param {string} userId - User ID (for auth check on assets)
 * @returns {Promise<import("./schema").BrandKit|null>}
 */
export async function buildBrandKitFromBrandingId(supabase, brandingId, userId) {
  // 1. Fetch branding with its parent business_profile
  const { data: branding, error: brandingError } = await supabase
    .from("branding")
    .select("*")
    .eq("id", brandingId)
    .single();

  if (brandingError || !branding) {
    console.error("[buildBrandKit] branding fetch error:", brandingError?.message);
    return null;
  }

  // 2. Fetch business profile, assets, and economics in parallel
  const [bpResult, assetsResult, economics] = await Promise.all([
    supabase
      .from("business_profiles")
      .select("id, user_id, business_name, business_description, industry, target_audience, source_url, has_product_images, industry_benchmarks, benchmarks_fetched_at")
      .eq("id", branding.business_id)
      .single(),
    supabase
      .from("assets")
      .select("id, file_name, file_type, mime_type, storage_path, source_url, is_logo, asset_category, description")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    getBusinessEconomics(supabase, userId),
  ]);

  const bp = bpResult.data;
  const rawAssets = assetsResult.data || [];

  if (!bp) {
    console.error("[buildBrandKit] business_profiles not found for branding:", brandingId);
    return null;
  }

  // Auth check — branding must belong to this user's business profile
  if (bp.user_id !== userId) {
    console.error("[buildBrandKit] Access denied: branding does not belong to user");
    return null;
  }

  // Resolve accessible URLs for all assets
  const assets = await resolveAssetUrls(rawAssets, supabase);
  const aovCentsFromBranding = economics?.aov_cents_override || economics?.aov_cents || null;
  const profitMarginFromBranding = economics?.profit_margin_percent != null ? Number(economics.profit_margin_percent) : null;

  const colors = normalizeColors(branding.brand_colors);

  const raw = {
    id: branding.id,
    business_id: bp.id,
    business_name: bp.business_name,
    industry: bp.industry,
    business_description: bp.business_description,
    target_audience: bp.target_audience,
    website_url: bp.source_url,
    tagline: branding.tagline,
    aov_cents: aovCentsFromBranding,
    profit_margin_percent: profitMarginFromBranding,
    industry_benchmarks: bp.industry_benchmarks || null,
    benchmarks_fetched_at: bp.benchmarks_fetched_at || null,

    colors,
    typography: normalizeTypography(branding.typography_styles),
    visual_style_tags: branding.visual_style_tags || [],
    visual_profile: branding.visual_profile,
    photography_style: branding.photography_style,
    homepage_screenshot_url: branding.homepage_screenshot_url,

    brand_voice: (branding.brand_voice || []).filter(Boolean),
    tone_descriptors: (branding.tone_descriptors || []).filter(Boolean),
    value_props: (branding.value_props || []).filter(Boolean),
    words_to_avoid: (branding.words_to_avoid || []).filter(Boolean),

    ad_guidance: branding.ad_guidance,

    pain_points: branding.pain_points || null,
    use_cases: branding.use_cases || null,
    brand_voice_examples: (branding.brand_voice_examples || []).filter(Boolean),
    restricted_topics: branding.restricted_topics || null,
    brand_story: branding.brand_story || null,
    positioning_notes: branding.positioning_notes || null,
    key_materials: branding.key_materials || null,
    scraped_pages: branding.scraped_pages || null,

    assets,
    logo_url: findLogoUrl(assets) || branding.homepage_screenshot_url || null,
    has_product_images: bp.has_product_images || hasProductImages(assets),
  };

  return brandKitSchema.parse(raw);
}

// ── Helpers ──────────────────────────────────────────────────────────

/**
 * Resolve accessible URLs for all assets.
 * Uses source_url if available, otherwise generates a signed URL from storage_path.
 * Adds a `source_url` field to each asset so downstream code can rely on it.
 */
async function resolveAssetUrls(assets, supabase) {
  if (!assets || assets.length === 0) return [];

  return Promise.all(
    assets.map(async (asset) => {
      if (asset.source_url) return asset;
      if (!asset.storage_path) return asset;

      try {
        const { data } = await supabase.storage
          .from("assets")
          .createSignedUrl(asset.storage_path, 31536000); // 1 year
        const signedUrl = data?.signedUrl || null;

        // Cache the signed URL so future requests skip this call
        if (signedUrl && asset.id) {
          supabase.from("assets").update({ source_url: signedUrl }).eq("id", asset.id).then(() => {});
        }

        return { ...asset, source_url: signedUrl };
      } catch (e) {
        console.warn(`[buildBrandKit] Failed to sign URL for ${asset.file_name}:`, e.message);
        return asset;
      }
    })
  );
}

/**
 * Normalize typography_styles from DB.
 * Handles both string arrays (["Inter", "Roboto"]) and object arrays ([{ family, role }]).
 * Always returns an array of { family, role? } objects.
 */
function normalizeTypography(raw) {
  if (!raw) return [];
  if (!Array.isArray(raw)) return [];
  return raw.map((item, i) => {
    if (typeof item === "string") {
      // Plain font name string — convert to object with inferred role
      const role = i === 0 ? "heading" : i === 1 ? "body" : "accent";
      return { family: item, role };
    }
    // Already an object
    return item;
  }).filter((t) => t?.family);
}

/**
 * Normalize brand_colors from DB (handles flat array and grouped object).
 * Always returns a flat array of { hex, label?, role? }.
 */
function normalizeColors(raw) {
  if (!raw) return [];

  // Already a flat array of color objects
  if (Array.isArray(raw)) {
    return raw.filter((c) => c?.hex);
  }

  // Grouped format: { primary: [...], secondary: [...], accent: [...] }
  const result = [];
  for (const [role, colors] of Object.entries(raw)) {
    if (Array.isArray(colors)) {
      colors.filter((c) => c?.hex).forEach((c) => result.push({ ...c, role }));
    }
  }
  return result;
}

/**
 * Find a logo URL from assets.
 */
function findLogoUrl(assets) {
  const logo = assets?.find((a) => a.is_logo || a.asset_category === "logo");
  return logo?.source_url || null;
}

/**
 * Check if assets contain product images.
 *
 * ⚠️ A SCREENSHOT COUNTS, and until 2026-09-09 it did not. This flag is what tells
 * the shot menu the business has something real to photograph; a SaaS whose only
 * asset was a picture of its own interface reported "nothing", so its menu was
 * built for a business with no product at all. See productAssets.js.
 */
function hasProductImages(assets) {
  return (assets || []).some(isProductAsset);
}
