/**
 * Data Context Service
 * Fetches user data for AI context injection (assets, brand kit, integrations)
 */

/**
 * Fetch full brand kit as a text summary for system prompt injection.
 * @param {object} supabase - Supabase client
 * @param {string} userId - User ID
 * @returns {Promise<string|null>} Formatted brand context or null
 */
export async function fetchBrandContext(supabase, userId) {
  const { data: bp } = await supabase
    .from("business_profiles")
    .select("id, business_name, industry, business_description, target_audience, source_url")
    .eq("user_id", userId)
    .order("last_scraped_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (!bp) return null;

  // Fetch branding + user assets in parallel
  const [brandingResult, assetsResult] = await Promise.all([
    supabase
      .from("branding")
      .select("brand_colors, brand_voice, typography_styles, visual_style_tags, visual_profile, value_props, photography_style, ad_guidance, words_to_avoid")
      .eq("business_id", bp.id)
      .single(),
    supabase
      .from("assets")
      .select("file_name, is_logo, asset_category, source_url, storage_path")
      .eq("user_id", userId)
      .limit(20),
  ]);

  const branding = brandingResult.data;
  let allAssets = assetsResult.data || [];

  if (assetsResult.error) {
    console.error("[BrandContext] Assets query error:", assetsResult.error);
  }

  // Generate signed URLs for assets so the AI can display them
  if (allAssets.length) {
    const signed = await Promise.all(
      allAssets.map(async (a) => {
        if (a.source_url) return { ...a, url: a.source_url };
        if (!a.storage_path) return { ...a, url: null };
        const { data } = await supabase.storage
          .from("assets")
          .createSignedUrl(a.storage_path, 3600); // 1 hour
        return { ...a, url: data?.signedUrl || null };
      })
    );
    allAssets = signed;
  }

  const logoAssets = allAssets.filter(a => a.is_logo || a.asset_category === "logo");

  const lines = [];

  // Business info
  if (bp.business_name) lines.push(`Business: ${bp.business_name}`);
  if (bp.industry) lines.push(`Industry: ${bp.industry}`);
  if (bp.business_description) lines.push(`Description: ${bp.business_description}`);
  if (bp.target_audience) lines.push(`Target audience: ${bp.target_audience}`);
  if (bp.source_url) lines.push(`Website: ${bp.source_url}`);

  // Logo — include display-ready markdown
  if (logoAssets.length) {
    const logos = logoAssets
      .map(a => a.url ? `![${a.file_name}](${a.url})` : a.file_name)
      .join("\n");
    lines.push(`Logo:\n${logos}`);
  }

  // Other assets — include URLs so AI can display them
  const nonLogoAssets = allAssets.filter(a => !a.is_logo && a.asset_category !== "logo");
  if (nonLogoAssets.length) {
    const assetLines = nonLogoAssets.map(a => {
      const cat = a.asset_category || "image";
      return a.url ? `- ${a.file_name} (${cat}): ![${a.file_name}](${a.url})` : `- ${a.file_name} (${cat})`;
    });
    lines.push(`Assets:\n${assetLines.join("\n")}`);
  }

  // Colors
  const colors = branding?.brand_colors;
  if (Array.isArray(colors) && colors.length) {
    // Handle both flat array and grouped (primary/secondary) formats
    const swatches = colors
      .filter(c => c?.hex)
      .map(c => `${c.label || "color"}: ${c.hex}`)
      .join(", ");
    if (swatches) lines.push(`Colors: ${swatches}`);
  } else if (colors?.primary || colors?.secondary) {
    const parts = [];
    if (colors.primary?.[0]?.hex) parts.push(`Primary: ${colors.primary[0].hex}`);
    if (colors.secondary?.[0]?.hex) parts.push(`Secondary: ${colors.secondary[0].hex}`);
    if (parts.length) lines.push(`Colors: ${parts.join(", ")}`);
  }

  // Voice
  if (branding?.brand_voice?.length) {
    lines.push(`Brand voice: ${branding.brand_voice.join(", ")}`);
  }

  // Typography
  if (branding?.typography_styles?.length) {
    const fonts = branding.typography_styles
      .filter(t => t?.family)
      .map(t => `${t.role || "font"}: ${t.family}`)
      .join(", ");
    if (fonts) lines.push(`Typography: ${fonts}`);
  }

  // Visual style
  if (branding?.visual_style_tags?.length) {
    lines.push(`Visual style: ${branding.visual_style_tags.join(", ")}`);
  }
  if (branding?.photography_style) {
    lines.push(`Photography style: ${branding.photography_style}`);
  }
  if (branding?.visual_profile) {
    const vp = branding.visual_profile;
    const vpParts = [];
    if (vp.aesthetic) vpParts.push(`aesthetic: ${vp.aesthetic}`);
    if (vp.mood) vpParts.push(`mood: ${vp.mood}`);
    if (vp.lighting) vpParts.push(`lighting: ${vp.lighting}`);
    if (vpParts.length) lines.push(`Visual profile: ${vpParts.join(", ")}`);
  }

  // Value props
  if (branding?.value_props?.length) {
    lines.push(`Value propositions: ${branding.value_props.join(", ")}`);
  }

  // Words to avoid
  if (branding?.words_to_avoid?.length) {
    lines.push(`Words to avoid: ${branding.words_to_avoid.join(", ")}`);
  }

  // Ad guidance
  if (branding?.ad_guidance) {
    const ag = branding.ad_guidance;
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
