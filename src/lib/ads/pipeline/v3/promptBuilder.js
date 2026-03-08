/**
 * V3 Image Pipeline — Prompt Builder
 *
 * Takes a raw prompt (or auto-generates one) and enriches it with
 * brand-kit context, optimised per model.
 *
 * Each model has different knobs:
 *   - Ideogram V3: color_palette, style, rendering_speed
 *   - Recraft V3:  style ("vector_illustration"), colors in prompt text
 *   - Flux Kontext: natural-language edit prompt
 *   - Bria Product Shot: scene_description + optional ref_image_url
 *   - Bria:        no prompt needed (utility models)
 *   - Qwen Edit:   merge instruction with spatial detail
 */

import { CAPABILITY_MAP, ASPECT_RATIO_MAP } from "./modelKnowledge";

// ── Brand context helpers ─────────────────────────────────────────────

/**
 * Convert brandKit.colors → Ideogram color_palette.members format.
 * @param {Array} colors — [{ hex, label?, role? }]
 * @returns {{ members: Array }} | undefined
 */
export function buildIdeogramColorPalette(colors) {
  if (!colors?.length) return undefined;

  const members = colors.slice(0, 5).map((c) => {
    const hex = c.hex.replace("#", "");
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    const weight = c.role === "primary" ? 0.7 : c.role === "secondary" ? 0.5 : 0.3;
    return { rgb: { r, g, b }, color_weight: weight };
  });

  return { members };
}

/**
 * Build a brand style suffix to append to prompts.
 * Keeps it short — just the most useful brand signals.
 */
function brandStyleSuffix(brandKit) {
  if (!brandKit) return "";

  const parts = [];

  if (brandKit.visual_style_tags?.length) {
    parts.push(brandKit.visual_style_tags.slice(0, 4).join(", ") + " style");
  }
  if (brandKit.photography_style) {
    parts.push(brandKit.photography_style);
  }
  if (brandKit.visual_profile?.mood) {
    parts.push(`${brandKit.visual_profile.mood} mood`);
  }
  if (brandKit.visual_profile?.lighting) {
    parts.push(`${brandKit.visual_profile.lighting} lighting`);
  }
  if (brandKit.colors?.length) {
    const primary = brandKit.colors.find((c) => c.role === "primary");
    if (primary) {
      parts.push(`brand color ${primary.hex}`);
    }
  }

  return parts.length ? `. ${parts.join(", ")}` : "";
}

/**
 * Build a brand voice prefix for ad copy / text-heavy prompts.
 */
function brandVoiceHint(brandKit) {
  if (!brandKit) return "";

  const parts = [];

  if (brandKit.brand_voice?.length) {
    parts.push(`Voice: ${brandKit.brand_voice.slice(0, 3).join(", ")}`);
  }
  if (brandKit.tone_descriptors?.length) {
    parts.push(`Tone: ${brandKit.tone_descriptors.slice(0, 3).join(", ")}`);
  }

  return parts.length ? `[${parts.join(". ")}] ` : "";
}

// ── Per-capability prompt enrichment ──────────────────────────────────

/**
 * Build the complete fal.ai input for a pipeline step.
 *
 * @param {Object} params
 * @param {string} params.capability — Capability ID
 * @param {string|null} params.promptOverride — Custom prompt from the plan
 * @param {string} params.userQuery — Original user query (fallback prompt source)
 * @param {Object|null} params.brandKit — Structured brand data
 * @param {string} params.aspectRatio — Key from ASPECT_RATIO_MAP (e.g. "square")
 * @param {Object} params.resolvedInputs — Already-resolved input URLs { image_url, image_urls, mask_url }
 * @returns {Object} Complete input object for fal.subscribe
 */
export function buildStepInput({ capability, promptOverride, userQuery, brandKit, aspectRatio, resolvedInputs }) {
  const cap = CAPABILITY_MAP[capability];
  if (!cap) throw new Error(`Unknown capability: ${capability}`);

  const ar = ASPECT_RATIO_MAP[aspectRatio] || ASPECT_RATIO_MAP.square;
  const basePrompt = promptOverride || userQuery;

  // ── Utility models (no prompt) ──
  if (capability === "remove_background") {
    return {
      image_url: resolvedInputs.image_url,
    };
  }

  if (capability === "erase_object") {
    return {
      prompt: basePrompt,
      image_url: resolvedInputs.image_url,
      guidance_scale: 3.5,
      output_format: "png",
      num_images: 1,
    };
  }

  // ── Ideogram V3 (text + full ad) ──
  if (capability === "add_text_typography" || capability === "full_ad_design") {
    const prompt = brandVoiceHint(brandKit) + basePrompt + brandStyleSuffix(brandKit);
    return {
      prompt,
      image_size: ar.falSize,
      style: capability === "full_ad_design" ? "DESIGN" : "AUTO",
      rendering_speed: "QUALITY",
      expand_prompt: true,
      num_images: 1,
      negative_prompt: brandKit?.words_to_avoid?.length
        ? brandKit.words_to_avoid.join(", ")
        : "",
      ...(brandKit?.colors?.length && {
        color_palette: buildIdeogramColorPalette(brandKit.colors),
      }),
    };
  }

  // ── Bria Product Shot (scene placement) ──
  if (capability === "scene_placement") {
    const sceneDesc = basePrompt + brandStyleSuffix(brandKit);
    const input = {
      image_url: resolvedInputs.image_url,
      scene_description: sceneDesc,
    };
    // If a reference background image was provided, include it
    if (resolvedInputs.ref_image_url) {
      input.ref_image_url = resolvedInputs.ref_image_url;
    }
    return input;
  }

  // ── Qwen Edit (composite / merge) ──
  if (capability === "composite_images") {
    const prompt = basePrompt + brandStyleSuffix(brandKit);
    return {
      prompt,
      image_urls: resolvedInputs.image_urls || [resolvedInputs.image_url],
    };
  }

  // ── Recraft V3 (logo / vector) ──
  if (capability === "logo_vector_art") {
    // Inject brand colors as text since Recraft doesn't have a color_palette param
    let prompt = basePrompt;
    if (brandKit?.colors?.length) {
      const colorList = brandKit.colors
        .slice(0, 3)
        .map((c) => `${c.hex}${c.label ? ` (${c.label})` : ""}`)
        .join(", ");
      prompt += `. Use these brand colors: ${colorList}`;
    }
    prompt += brandStyleSuffix(brandKit);

    return {
      prompt,
      style: "vector_illustration",
      image_size: { width: ar.width, height: ar.height },
      output_format: "png",
    };
  }

  // ── Flux Kontext (in-context edit) ──
  if (capability === "in_context_edit") {
    return {
      prompt: basePrompt,
      image_url: resolvedInputs.image_url,
      guidance_scale: 3.5,
      output_format: "png",
      num_images: 1,
    };
  }

  // Fallback — pass prompt + whatever inputs were resolved
  console.warn(`[PromptBuilder] No specific builder for ${capability}, using fallback`);
  return {
    prompt: basePrompt + brandStyleSuffix(brandKit),
    ...resolvedInputs,
  };
}
