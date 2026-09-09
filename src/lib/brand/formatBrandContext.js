/**
 * Format Brand Context
 * Converts a structured BrandKit object into a human-readable text block
 * suitable for injection into AI system prompts.
 *
 * This replaces the inline formatting previously done in data-context.js.
 */

import { countProductAssets } from "./productAssets";

/**
 * Format a BrandKit into a text summary for system prompt injection.
 * @param {import("./schema").BrandKit} kit - Structured brand kit
 * @param {Object} [opts]
 * @param {"default"|"creative"} [opts.mode] - "creative" includes extended
 *   feedstock (pain_points, use_cases, brand_voice_examples, brand_story,
 *   positioning_notes, restricted_topics). Default omits to keep
 *   non-creative system prompts compact.
 * @returns {string|null} Formatted text or null if kit is empty
 */
export function formatBrandContext(kit, opts = {}) {
  if (!kit) return null;
  const mode = opts.mode === "creative" ? "creative" : "default";

  const lines = [];

  // ── Business info ────────────────────────────────────────────────
  if (kit.business_name) lines.push(`Business: ${kit.business_name}`);
  if (kit.industry) lines.push(`Industry: ${kit.industry}`);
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
    // ⚠️ COUNTED WITH THE SAME LIST THE FLAG ABOVE WAS SET FROM. When this filter
    // said "product" only and the flag had already accepted a screenshot, a software
    // business read "Product images: 0 available" directly under a line telling Blot
    // to build product-centric creative.
    const productCount = countProductAssets(kit.assets);
    lines.push(`Product images: ${productCount} available`);
    lines.push(`Product focus: Use product-centric creatives when possible. Reference the product in hooks and headlines.`);
  }
  const totalAssets = kit.assets?.length || 0;
  if (totalAssets > 0) {
    lines.push(`Total assets: ${totalAssets}`);
  }

  // ── Creative-mode extended feedstock ────────────────────────────
  // Only included for creative-phase prompts to keep default chat
  // turns compact. brand_voice_examples comes first because concrete
  // examples are the highest-authority voice anchor.
  if (mode === "creative") {
    if (kit.brand_voice_examples?.length) {
      lines.push(`Brand voice examples (highest-authority voice anchor):`);
      for (const ex of kit.brand_voice_examples) {
        lines.push(`  - ${ex}`);
      }
    }
    if (kit.pain_points && (Array.isArray(kit.pain_points) ? kit.pain_points.length : true)) {
      lines.push(`Pain points: ${stringifyJson(kit.pain_points)}`);
    }
    if (kit.use_cases && (Array.isArray(kit.use_cases) ? kit.use_cases.length : true)) {
      lines.push(`Use cases: ${stringifyJson(kit.use_cases)}`);
    }
    if (kit.brand_story) {
      lines.push(`Brand story: ${kit.brand_story}`);
    }
    if (kit.positioning_notes) {
      lines.push(`Positioning: ${kit.positioning_notes}`);
    }
    if (kit.restricted_topics && (Array.isArray(kit.restricted_topics) ? kit.restricted_topics.length : true)) {
      lines.push(`Restricted topics (must avoid): ${stringifyJson(kit.restricted_topics)}`);
    }
  }

  return lines.length > 0 ? lines.join("\n") : null;
}

function stringifyJson(v) {
  if (v == null) return "";
  if (typeof v === "string") return v;
  try { return JSON.stringify(v); } catch (_) { return String(v); }
}
