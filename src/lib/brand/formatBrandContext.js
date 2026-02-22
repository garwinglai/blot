/**
 * Format Brand Context
 * Converts a structured BrandKit object into a human-readable text block
 * suitable for injection into AI system prompts.
 *
 * This replaces the inline formatting previously done in data-context.js.
 */

/**
 * Format a BrandKit into a text summary for system prompt injection.
 * @param {import("./schema").BrandKit} kit - Structured brand kit
 * @returns {string|null} Formatted text or null if kit is empty
 */
export function formatBrandContext(kit) {
  if (!kit) return null;

  const lines = [];

  // ── Business info ────────────────────────────────────────────────
  if (kit.business_name) lines.push(`Business: ${kit.business_name}`);
  if (kit.industry) lines.push(`Industry: ${kit.industry}`);
  if (kit.business_type) lines.push(`Business type: ${kit.business_type}`);
  if (kit.business_description) lines.push(`Description: ${kit.business_description}`);
  if (kit.target_audience) lines.push(`Target audience: ${kit.target_audience}`);
  if (kit.website_url) lines.push(`Website: ${kit.website_url}`);
  if (kit.tagline) lines.push(`Tagline: ${kit.tagline}`);

  // ── Colors ───────────────────────────────────────────────────────
  if (kit.colors?.length) {
    const swatches = kit.colors
      .map((c) => {
        const parts = [c.hex];
        if (c.label) parts.unshift(c.label);
        if (c.role) parts.push(`(${c.role})`);
        return parts.join(" ");
      })
      .join(", ");
    lines.push(`Colors: ${swatches}`);
  }

  // ── Typography ───────────────────────────────────────────────────
  if (kit.typography?.length) {
    const fonts = kit.typography
      .filter((t) => t?.family)
      .map((t) => `${t.role || "font"}: ${t.family}`)
      .join(", ");
    if (fonts) lines.push(`Typography: ${fonts}`);
  }

  // ── Visual style ─────────────────────────────────────────────────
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
    if (vp.color_temperature) vpParts.push(`temperature: ${vp.color_temperature}`);
    if (vpParts.length) lines.push(`Visual profile: ${vpParts.join(", ")}`);
  }

  // ── Voice & messaging ───────────────────────────────────────────
  if (kit.brand_voice?.length) {
    lines.push(`Brand voice: ${kit.brand_voice.join(", ")}`);
  }
  if (kit.tone_descriptors?.length) {
    lines.push(`Tone: ${kit.tone_descriptors.join(", ")}`);
  }
  if (kit.value_props?.length) {
    lines.push(`Value propositions: ${kit.value_props.join(", ")}`);
  }
  if (kit.words_to_avoid?.length) {
    lines.push(`Words to avoid: ${kit.words_to_avoid.join(", ")}`);
  }

  // ── Ad guidance ─────────────────────────────────────────────────
  if (kit.ad_guidance) {
    const ag = kit.ad_guidance;
    if (ag.headline_style) lines.push(`Headline style: ${ag.headline_style}`);
    if (ag.cta_style) lines.push(`CTA style: ${ag.cta_style}`);
    if (ag.competitive_angle) lines.push(`Competitive angle: ${ag.competitive_angle}`);
    if (ag.recommended_formats?.length) {
      lines.push(`Recommended formats: ${ag.recommended_formats.join(", ")}`);
    }
  }

  // ── Assets summary ──────────────────────────────────────────────
  if (kit.logo_url) {
    lines.push(`Logo: available`);
  }
  if (kit.has_product_images) {
    const productCount = kit.assets?.filter(
      (a) => a.asset_category === "product"
    ).length || 0;
    lines.push(`Product images: ${productCount} available`);
    lines.push(`Product focus: Use product-centric creatives when possible. Reference the product in hooks and headlines.`);
  }
  const totalAssets = kit.assets?.length || 0;
  if (totalAssets > 0) {
    lines.push(`Total assets: ${totalAssets}`);
  }

  return lines.length > 0 ? lines.join("\n") : null;
}
