/**
 * Data Context Service
 * Fetches user data for AI context injection (assets, brand kit, integrations)
 */

/**
 * Format an already-fetched BrandKit object into a text summary for system prompt injection.
 * Pure function — no DB calls. Replaces the old fetchBrandContext() which duplicated queries.
 * @param {import("@/lib/brand/schema").BrandKit|null} kit - BrandKit from buildBrandKit()
 * @returns {string|null} Formatted brand context or null
 */
export function formatBrandKitAsContext(kit) {
  if (!kit) return null;

  const lines = [];

  if (kit.business_name) lines.push(`Business: ${kit.business_name}`);
  if (kit.industry) lines.push(`Industry: ${kit.industry}`);
  if (kit.business_description) lines.push(`Description: ${kit.business_description}`);
  if (kit.target_audience) lines.push(`Target audience: ${kit.target_audience}`);
  if (kit.website_url) lines.push(`Website: ${kit.website_url}`);

  // Logo
  if (kit.logo_url) {
    lines.push(`Logo:\n![logo](${kit.logo_url})`);
  }

  // Assets (excluding logos)
  const nonLogoAssets = (kit.assets || []).filter(a => !a.is_logo && a.asset_category !== "logo");
  if (nonLogoAssets.length) {
    const assetLines = nonLogoAssets.slice(0, 20).map(a => {
      const cat = a.asset_category || "image";
      return a.source_url ? `- ${a.file_name} (${cat}): ![${a.file_name}](${a.source_url})` : `- ${a.file_name} (${cat})`;
    });
    lines.push(`Assets:\n${assetLines.join("\n")}`);
  }

  // Colors
  const colors = kit.colors;
  if (Array.isArray(colors) && colors.length) {
    const swatches = colors
      .filter(c => c?.hex)
      .map(c => `${c.label || "color"}: ${c.hex}`)
      .join(", ");
    if (swatches) lines.push(`Colors: ${swatches}`);
  }

  if (kit.brand_voice?.length) {
    lines.push(`Brand voice: ${kit.brand_voice.join(", ")}`);
  }

  if (kit.typography?.length) {
    const fonts = kit.typography
      .filter(t => t?.family)
      .map(t => `${t.role || "font"}: ${t.family}`)
      .join(", ");
    if (fonts) lines.push(`Typography: ${fonts}`);
  }

  if (kit.visual_style_tags?.length) {
    lines.push(`Visual style: ${kit.visual_style_tags.join(", ")}`);
  }
  if (kit.photography_style) {
    lines.push(`Photography style: ${kit.photography_style}`);
  }
  if (kit.visual_profile) {
    const vp = kit.visual_profile;
    const vpParts = [];
    if (vp.aesthetic) vpParts.push(`aesthetic: ${vp.aesthetic}`);
    if (vp.mood) vpParts.push(`mood: ${vp.mood}`);
    if (vp.lighting) vpParts.push(`lighting: ${vp.lighting}`);
    if (vpParts.length) lines.push(`Visual profile: ${vpParts.join(", ")}`);
  }

  if (kit.value_props?.length) {
    lines.push(`Value propositions: ${kit.value_props.join(", ")}`);
  }

  if (kit.words_to_avoid?.length) {
    lines.push(`Words to avoid: ${kit.words_to_avoid.join(", ")}`);
  }

  if (kit.ad_guidance) {
    const ag = kit.ad_guidance;
    if (ag.headline_style) lines.push(`Headline style: ${ag.headline_style}`);
    if (ag.cta_style) lines.push(`CTA style: ${ag.cta_style}`);
  }

  return lines.length > 0 ? lines.join("\n") : null;
}

/**
 * Fetch user data needed for chat context
 * @param {object} supabase - Supabase client
 * @param {string} userId - User ID
 * @param {object} mentions - Mentioned items { assets: [], integrations: [] }
 * @returns {Promise<object>} User data for context
 */
export async function fetchUserData(supabase, userId, mentions) {
  const userData = {
    assets: [],
    brandKit: null,
    integrations: [],
    figmaAssets: [],
  };

  const needsAssets = mentions?.assets?.length > 0;
  const needsBrand = mentions?.brand?.length > 0;
  const needsIntegrations = mentions?.integrations?.length > 0;

  const promises = [];

  if (needsAssets) {
    promises.push(
      supabase
        .from("assets")
        .select("id, file_name, file_type, mime_type")
        .eq("user_id", userId)
        .then(({ data }) => {
          userData.assets = data || [];
        })
    );
  }

  if (needsBrand) {
    // Must look up business_profiles first to get the correct business_id
    promises.push(
      supabase
        .from("business_profiles")
        .select("id")
        .eq("user_id", userId)
        .order("last_scraped_at", { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle()
        .then(({ data: bp }) => {
          if (!bp) return;
          return supabase
            .from("branding")
            .select("brand_colors, typography_styles, brand_voice")
            .eq("business_id", bp.id)
            .single()
            .then(({ data }) => {
              if (data) {
                userData.brandKit = {
                  colors: data.brand_colors || [],
                  typography: data.typography_styles || {},
                  voice: data.brand_voice || [],
                };
              }
            });
        })
    );
  }

  if (needsIntegrations) {
    promises.push(
      supabase
        .from("user_integrations")
        .select("platform, metadata, is_active, last_synced_at")
        .eq("user_id", userId)
        .eq("is_active", true)
        .then(({ data }) => {
          userData.integrations = data || [];
        })
    );

    // Also fetch Figma assets if Figma is mentioned
    if (mentions?.integrations?.includes("figma")) {
      promises.push(
        supabase
          .from("brand_assets")
          .select("name, asset_type, value")
          .eq("user_id", userId)
          .eq("source", "figma")
          .then(({ data }) => {
            userData.figmaAssets = data || [];
          })
      );
    }
  }

  await Promise.all(promises);
  return userData;
}
