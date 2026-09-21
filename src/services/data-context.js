/**
 * Data Context Service
 * Fetches user data for AI context injection (assets, brand kit)
 */

/**
 * Format an already-fetched BrandKit object into a text summary for system prompt injection.
 * Pure function — no DB calls. Replaces the old fetchBrandContext() which duplicated queries.
 * @param {import("@/lib/brand/schema").BrandKit|null} kit - BrandKit from buildBrandKit()
 * @returns {string|null} Formatted brand context or null
 */
/** Numbered so the model can point at one, and bounded so a long list cannot eat the prompt. */
function asList(items, max = 8) {
  const clean = (Array.isArray(items) ? items : [])
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter(Boolean)
    .slice(0, max);
  return clean.length ? `\n${clean.map((s) => `  - ${s}`).join("\n")}` : "";
}

function truncate(s, max) {
  const t = typeof s === "string" ? s.trim() : "";
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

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

  /**
   * ## ⚠️ ANGLE FEEDSTOCK — THE FIX FOR "BLOT KEEPS PROPOSING THE SAME TWO ANGLES"
   *
   * Every field below was already loaded onto the brand kit on every single turn
   * (buildBrandKit.js labels them "feedstock for creative-phase prompts") and rendered
   * NOWHERE. This function predates them. So the entire brand material an angle could
   * be written from was `value_props` — four generic capability lines — plus one
   * `target_audience` sentence.
   *
   * The consequence is exactly what the owner reported. Verified on the live 2026-09-10
   * run: both shipped angles' stored `anchor_quote` values are `value_props[1]` and
   * `value_props[0]`, character for character, and all six angles offered map onto just
   * three of those four strings. A model handed four capability statements writes
   * paraphrases of four capability statements, on every run, forever. That is not
   * templating in the backend — it is starvation at the front.
   *
   * Meanwhile `pain_points` on that same account held "Ad creative fatigue hitting in as
   * few as 5 days", "Not knowing when to scale, pause or kill an ad", "Re-briefing an AI
   * or agency from scratch every time" — three sharp, non-obvious angles, sitting one
   * table away from a prompt that never saw them.
   *
   * ## ⚠️ RAW MATERIAL TO INVENT FROM, NOT FINDINGS TO READ BACK
   *
   * The diagnosis beat forbids reciting these to the owner as a claim about their buyer,
   * and that ban is right and stays: these lines are Blot's own guess from a homepage
   * scrape, and at least one live row holds another company's product entirely. But
   * "never tell the owner this is who their buyer is" and "never let it spark an idea"
   * are different rules. Angles are PROPOSED and the owner approves every one before a
   * cent is spent, so a wrong starting point costs a rejected suggestion. Silence costs
   * the same two angles every time. The framing line below is what keeps those apart.
   */
  const feedstock = [];
  if (kit.tagline) feedstock.push(`Tagline: ${kit.tagline}`);
  if (kit.pain_points?.length) {
    feedstock.push(`Problems this product is said to solve: ${asList(kit.pain_points)}`);
  }
  if (kit.use_cases?.length) {
    feedstock.push(`Situations it gets used in: ${asList(kit.use_cases)}`);
  }
  if (kit.positioning_notes) feedstock.push(`Positioning: ${truncate(kit.positioning_notes, 600)}`);
  if (kit.brand_story) feedstock.push(`Origin story: ${truncate(kit.brand_story, 600)}`);
  if (kit.brand_voice_examples?.length) {
    feedstock.push(`How the brand actually writes: ${asList(kit.brand_voice_examples.slice(0, 5))}`);
  }
  if (feedstock.length) {
    lines.push("");
    lines.push("[ANGLE FEEDSTOCK — raw material, not findings]");
    lines.push(
      "Mine this for the buyer reasons worth testing. It is DERIVED — Blot wrote it from"
      + " their website at onboarding, and on some accounts it is wrong or belongs to another"
      + " brand. So use it to generate candidates the owner can reject, and NEVER recite it"
      + " back to them as a statement about who their customers are or what they feel.",
    );
    lines.push(...feedstock);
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
 * @param {object} mentions - Mentioned items { assets: [], brand: [] }
 * @returns {Promise<object>} User data for context
 */
export async function fetchUserData(supabase, userId, mentions) {
  const userData = {
    assets: [],
    brandKit: null,
  };

  const needsAssets = mentions?.assets?.length > 0;
  const needsBrand = mentions?.brand?.length > 0;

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

  await Promise.all(promises);
  return userData;
}
