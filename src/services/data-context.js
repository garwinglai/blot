/**
 * Data Context Service
 * Fetches user data for AI context injection (assets, brand kit, integrations)
 */

/**
 * Fetch brand kit as a text summary for system prompt injection.
 * @param {object} supabase - Supabase client
 * @param {string} userId - User ID
 * @returns {Promise<string|null>} Formatted brand context or null
 */
export async function fetchBrandContext(supabase, userId) {
  const { data: bp } = await supabase
    .from("business_profiles")
    .select("id, business_name, industry, target_audience")
    .eq("user_id", userId)
    .single();

  if (!bp) return null;

  const { data: branding } = await supabase
    .from("branding")
    .select("brand_colors, brand_voice, typography_styles")
    .eq("business_id", bp.id)
    .single();

  const lines = [];
  if (bp.business_name) lines.push(`Business: ${bp.business_name}`);
  if (bp.industry) lines.push(`Industry: ${bp.industry}`);
  if (bp.target_audience) lines.push(`Audience: ${bp.target_audience}`);

  if (branding?.brand_voice?.length) {
    lines.push(`Voice: ${branding.brand_voice.join(", ")}`);
  }

  const colors = branding?.brand_colors;
  if (colors?.primary?.[0]?.hex || colors?.secondary?.[0]?.hex) {
    const swatches = [];
    if (colors.primary?.[0]?.hex) swatches.push(`Primary: ${colors.primary[0].hex}`);
    if (colors.secondary?.[0]?.hex) swatches.push(`Secondary: ${colors.secondary[0].hex}`);
    lines.push(`Colors: ${swatches.join(", ")}`);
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
    promises.push(
      supabase
        .from("branding")
        .select("brand_colors, typography_styles, brand_voice")
        .eq("business_id", userId)
        .single()
        .then(({ data }) => {
          if (data) {
            userData.brandKit = {
              colors: data.brand_colors || [],
              typography: data.typography_styles || {},
              voice: data.brand_voice || [],
            };
          }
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
