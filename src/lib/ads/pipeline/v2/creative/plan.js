/**
 * Creative Planning — single LLM call per creative.
 *
 * Claude picks:
 *   - templateId (from our registry)
 *   - bgClass + bgConfig
 *   - copy (headline + subhead with colors)
 *
 * Angle is provided externally (from the batch / user request).
 * The LLM is tightly constrained — it can only choose from our enums.
 */

import { generateText } from "ai";
import { chatModel } from "@/lib/ai/models";
import { TEMPLATES, TEMPLATE_IDS, getTemplatesForAngle } from "../templates";
import { BG_CLASS } from "../backgrounds";
import { SURFACE_KEYS } from "../backgrounds/surfaces";
import { ANGLE_TYPES } from "../../angles/angleTypes";
import { parseJsonFromResponse } from "../../utils/jsonParser";

/**
 * Plan a single creative.
 *
 * @param {Object} opts
 * @param {Object} opts.brandKit — full BrandKit
 * @param {string} opts.angle — e.g. "benefit", "social_proof"
 * @param {string} opts.format — "square" | "portrait" | "landscape" | "story"
 * @param {string} opts.productType — "transparent" | "full_scene"
 * @param {string} [opts.productDescription] — short description of the product
 * @param {string[]} [opts.excludeTemplates] — templates to avoid (for variety in batches)
 * @returns {Promise<Object>} CreativeSpec fields: templateId, bgClass, bgConfig, copy, fonts
 */
export async function planCreative({
  brandKit,
  angle,
  format = "square",
  productType,
  productDescription,
  excludeTemplates = [],
}) {
  const angleDef = ANGLE_TYPES[angle] || ANGLE_TYPES.benefit;

  // Filter compatible templates
  const compatible = getTemplatesForAngle(angle, format)
    .filter(({ id }) => !excludeTemplates.includes(id));
  const templateOptions = compatible.length > 0
    ? compatible
    : TEMPLATE_IDS.filter((id) => !excludeTemplates.includes(id)).map((id) => ({ id, template: TEMPLATES[id] }));

  // Build brand context for the prompt
  const brandColors = (brandKit.colors || []).map((c) => `${c.hex} (${c.role || c.label || "color"})`).join(", ");
  const brandFonts = (brandKit.typography || []).map((t) => t.family).join(", ") || "Inter, Montserrat";
  const primaryColor = brandKit.colors?.find((c) => c.role === "primary")?.hex || brandKit.colors?.[0]?.hex || "#1a1a2e";
  const accentColor = brandKit.colors?.find((c) => c.role === "accent")?.hex || brandKit.colors?.[1]?.hex || "#e8a87c";

  // For lifestyle images, force LIFESTYLE_CROP
  const allowedBgClasses = productType === "full_scene"
    ? [BG_CLASS.LIFESTYLE_CROP]
    : [BG_CLASS.FLAT_COLOR, BG_CLASS.GRADIENT, BG_CLASS.SURFACE_PHOTO, BG_CLASS.STUDIO_SHADOW];

  const prompt = buildPrompt({
    brandKit,
    brandColors,
    brandFonts,
    primaryColor,
    accentColor,
    angleDef,
    angle,
    format,
    productType,
    productDescription,
    templateOptions,
    allowedBgClasses,
  });

  try {
    const { text } = await generateText({
      model: chatModel,
      system: "You are an expert ad creative director. Output ONLY valid JSON. No markdown, no explanation.",
      prompt,
      maxTokens: 1500,
    });

    const plan = parseJsonFromResponse(text, "Creative plan");

    // Validate templateId
    if (!TEMPLATES[plan.templateId]) {
      console.warn(`[Plan] Invalid templateId "${plan.templateId}", using first compatible`);
      plan.templateId = templateOptions[0]?.id || "hero_center_text_split";
    }

    // Validate bgClass
    if (!allowedBgClasses.includes(plan.bgClass)) {
      plan.bgClass = allowedBgClasses[0];
    }

    // Enforce character limits
    const template = TEMPLATES[plan.templateId];
    const limits = template.charLimits || {};
    if (plan.headline?.text?.length > (limits.headline || 40)) {
      plan.headline.text = truncateAtWord(plan.headline.text, limits.headline || 40);
    }
    if (plan.subhead?.text?.length > (limits.subhead || 60)) {
      plan.subhead.text = truncateAtWord(plan.subhead.text, limits.subhead || 60);
    }

    // Build final spec fields
    return {
      templateId: plan.templateId,
      template: TEMPLATES[plan.templateId],
      bgClass: plan.bgClass,
      bgConfig: plan.bgConfig || { color: primaryColor },
      copy: {
        headline: {
          text: plan.headline?.text || "Discover Quality",
          color: plan.headline?.color || "#FFFFFF",
          emphasisWord: plan.headline?.emphasisWord || null,
          emphasisColor: plan.headline?.emphasisColor || accentColor,
        },
        subhead: {
          text: plan.subhead?.text || "",
          color: plan.subhead?.color || "rgba(255,255,255,0.85)",
        },
      },
      fonts: {
        headline: plan.fonts?.headline || brandFonts.split(",")[0]?.trim() || "Montserrat",
        subhead: plan.fonts?.subhead || brandFonts.split(",")[1]?.trim() || "Inter",
      },
      reasoning: plan.reasoning || "",
    };
  } catch (err) {
    console.error("[Plan] LLM call failed, using fallback:", err.message);
    return buildFallback({ angle, format, templateOptions, primaryColor, accentColor, brandFonts, productType, allowedBgClasses });
  }
}

// ─── Prompt Builder ──────────────────────────────────────────────────

function buildPrompt({
  brandKit,
  brandColors,
  brandFonts,
  primaryColor,
  accentColor,
  angleDef,
  angle,
  format,
  productType,
  productDescription,
  templateOptions,
  allowedBgClasses,
}) {
  const templateList = templateOptions
    .map(({ id, template }) => {
      const limits = template.charLimits || {};
      return `  - ${id}: "${template.name}" (headline max ${limits.headline || 35} chars, subhead max ${limits.subhead || 55} chars)`;
    })
    .join("\n");

  const bgList = allowedBgClasses.join(" | ");

  const surfaceHint = allowedBgClasses.includes(BG_CLASS.SURFACE_PHOTO)
    ? `\nIf SURFACE_PHOTO, bgConfig must include "surfaceKey" from: ${SURFACE_KEYS.slice(0, 10).join(", ")}, ...`
    : "";

  return `Plan a Meta ad creative for this brand.

## Brand
Name: ${brandKit.business_name || "Brand"}
Industry: ${brandKit.industry || "general"}
Type: ${brandKit.business_type || "product"}
Description: ${brandKit.business_description || ""}
Target audience: ${brandKit.target_audience || "general consumers"}
Brand colors: ${brandColors || "none specified"}
Brand fonts: ${brandFonts}
Voice: ${(brandKit.brand_voice || []).join(", ") || "professional"}
Value props: ${(brandKit.value_props || []).join(", ") || "quality"}
Words to avoid: ${(brandKit.words_to_avoid || []).join(", ") || "none"}

## Product
${productDescription || "General brand product"}
Image type: ${productType} (${productType === "full_scene" ? "lifestyle photo — use LIFESTYLE_CROP" : "transparent PNG — choose a background"})

## Strategic Angle: ${angleDef.name}
${angleDef.description}
Energy: ${angleDef.energy_level} | Headline energy: ${angleDef.headline_energy}
Example: "${angleDef.example}"

## Available Templates (pick ONE):
${templateList}

## Available Background Classes (pick ONE):
${bgList}${surfaceHint}

## Rules
- Headline: 2-5 words. Bold. Not a sentence. Match the "${angle}" angle.
- Subhead: 5-12 words. Expands on headline.
- Use ONLY brand colors for text/backgrounds.
- For FLAT_COLOR bgConfig: { "color": "#hex" }
- For GRADIENT bgConfig: { "color1": "#hex", "color2": "#hex", "angle": 180 }
- For STUDIO_SHADOW bgConfig: { "color": "#hex", "spotlightColor": "#ffffff" }
- For LIFESTYLE_CROP bgConfig: {} (image is the background)
- Primary brand color: ${primaryColor}
- Accent color: ${accentColor}
- headline.emphasisWord: pick 1 word from the headline to highlight in the accent color.
- Ensure headline color has HIGH CONTRAST against the background.

## Output JSON (strict):
{
  "templateId": "one_of_the_ids",
  "bgClass": "one_of_the_classes",
  "bgConfig": { ... },
  "headline": { "text": "...", "color": "#FFFFFF", "emphasisWord": "...", "emphasisColor": "${accentColor}" },
  "subhead": { "text": "...", "color": "rgba(255,255,255,0.85)" },
  "fonts": { "headline": "FontName", "subhead": "FontName" },
  "reasoning": "brief explanation"
}`;
}

// ─── Fallback ────────────────────────────────────────────────────────

function buildFallback({ angle, format, templateOptions, primaryColor, accentColor, brandFonts, productType, allowedBgClasses }) {
  const templateId = templateOptions[0]?.id || "hero_center_text_split";
  const angleDef = ANGLE_TYPES[angle] || ANGLE_TYPES.benefit;

  return {
    templateId,
    template: TEMPLATES[templateId],
    bgClass: allowedBgClasses[0],
    bgConfig: allowedBgClasses[0] === BG_CLASS.GRADIENT
      ? { color1: primaryColor, color2: "#111111", angle: 180 }
      : { color: primaryColor },
    copy: {
      headline: {
        text: angleDef.example?.split("—")[0]?.trim()?.substring(0, 30) || "Discover Quality",
        color: "#FFFFFF",
        emphasisWord: null,
        emphasisColor: accentColor,
      },
      subhead: {
        text: "Premium products for you",
        color: "rgba(255,255,255,0.85)",
      },
    },
    fonts: {
      headline: brandFonts.split(",")[0]?.trim() || "Montserrat",
      subhead: brandFonts.split(",")[1]?.trim() || "Inter",
    },
    reasoning: "Fallback — LLM planning failed",
  };
}

// ─── Utility ─────────────────────────────────────────────────────────

function truncateAtWord(text, maxLen) {
  if (text.length <= maxLen) return text;
  const truncated = text.slice(0, maxLen);
  const lastSpace = truncated.lastIndexOf(" ");
  return lastSpace > maxLen * 0.5 ? truncated.slice(0, lastSpace).trim() : truncated.trim();
}
