/**
 * Step 2: Creative Direction
 *
 * Based on analysis, decides:
 * - Concept type (stat-driven, question, benefit, lifestyle)
 * - Energy level (calm, moderate, energetic)
 * - Design approach (minimal, dynamic, feature-focused, bold)
 * - Lighting direction for cohesion
 * - Hero strategy (product, AI-generated, typography-first)
 * - Color approach for the ad
 */

import { createFastModel } from "@/lib/ai/models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { parseJsonFromResponse } from "../utils/jsonParser";

const CREATIVE_DIRECTION_PROMPT = `You are a creative director deciding the visual approach for an ad.

## Brand Analysis:
{analysis}

## Visual Profile (from website):
{visual_profile}

## Brand Ad Guidance (CRITICAL - follow these rules):
{ad_guidance}

Note: If ad_guidance includes specific recommendations for:
- Layout preferences → use them to inform design_approach
- Color emphasis → use them to inform color_approach
- Typography style → use them to inform typography_direction
- Energy/mood → use them to inform energy_level
- Specific restrictions → follow them strictly

## Canvas:
{canvas}

## Your Task:
Decide the creative direction that will make this ad feel DESIGNED, not generated.
Consider the brand's personality and what will resonate with their audience.
IMPORTANT: Respect the brand's ad_guidance rules if provided - these are brand-specific guidelines.

## Output JSON:
{
  "concept_type": "stat-driven" | "question-based" | "benefit-focused" | "lifestyle" | "promo-centric",
  "concept_reasoning": "why this concept type fits the brand and goal",

  "energy_level": "calm" | "moderate" | "energetic",
  "energy_reasoning": "why this energy level matches the brand",

  "design_approach": "minimal" | "dynamic" | "feature-focused" | "bold",
  "design_reasoning": "why this approach works",

  "lighting_direction": "top-left" | "top-right" | "diffused" | "dramatic-side",
  "lighting_reasoning": "how this creates mood and cohesion",

  "hero_strategy": "product" | "ai-generated" | "typography-first",
  "hero_reasoning": "based on available assets and brand type",

  "color_approach": {
    "background_mood": "warm" | "cool" | "neutral",
    "use_brand_colors": boolean,
    "primary_application": "where to use primary color",
    "accent_application": "where to use accent color"
  },

  "typography_direction": {
    "headline_energy": "whisper" | "speak" | "shout",
    "hero_word_strategy": "last_word" | "keyword" | "number" | "benefit" | "brand_name",
    "size_variation": "subtle" | "moderate" | "dramatic",
    "recommended_techniques": ["list of 3-5 from: tight_line_height, mixed_colors, mixed_weights, shadow, long_shadow, neon_glow, equal_width, spaced_out, outline, gradient_fill, curved, reflection, text_behind"],
    "avoid_techniques": ["techniques that don't fit this brand"],
    "font_mood": "elegant" | "bold" | "friendly" | "modern" | "playful",
    "shadow_style": "subtle" | "strong" | "long" | "glow" | "none",
    "color_strategy": "monochrome" | "accent_hero" | "gradient" | "brand_heavy"
  },

  "skip_elements": boolean,  // true if minimal/clean design doesn't need floating elements

  "element_suggestions": [
    {
      "type": "what kind of floating element",
      "placement": "far-background" | "near-product",
      "purpose": "why this element adds to the story"
    }
  ],

  "background_approach": {
    "type": "clean" | "textured",
    "style": "gradient" | "subtle_texture" | "atmospheric" | "organic",
    "contextual_elements": "brand-specific elements that enhance the background (see guidelines below)",
    "reasoning": "why this background style fits the brand"
  },

  "cohesion_notes": "specific notes on how to make everything feel unified"
}

## Background Approach Guidelines (CRITICAL):
- DEFAULT to "clean" type - most ads need clean, uncluttered backgrounds
- Only use "textured" for artisanal, craft, or natural materials brands where realistic textures are on-brand
- Choose contextual_elements that are ABSTRACT and RELEVANT to the brand:
  - Pet products: "soft warm glow, cozy ambient lighting, gentle fur-like softness"
  - Skincare/Beauty: "dewy mist, water droplet bokeh, fresh morning light"
  - Food/Beverage: "soft steam wisps, warm appetizing glow, gentle bubble hints"
  - Tech/Modern: "clean light rays, subtle particle glow, smooth gradients"
  - Fashion: "soft studio lighting, elegant gradient transitions"
  - Fitness/Sports: "energetic light streaks, dynamic gradient flow"
  - Home/Lifestyle: "warm ambient glow, soft natural light, cozy warmth"
- NEVER suggest realistic scenes, furniture, rooms, or environments
- Keep contextual_elements ABSTRACT - they should suggest mood, not specific objects

## Element Guidelines:
- Set skip_elements: true for minimal designs where floating elements would clutter
- Only suggest elements that DIRECTLY relate to the brand's products/materials
- Elements should ADD to the visual story, not distract from it
- For "minimal" design_approach, skip_elements should typically be true

Make decisions that are SPECIFIC to this brand. A pet brand should feel different from a skincare brand.`;

/**
 * Generate creative direction for the ad
 * @param {Object} context - Pipeline context with analysis
 * @returns {Promise<Object>} Creative direction
 */
export async function generateCreativeDirection(context) {
  const { analysis, brandKit, canvas } = context;

  const model = createFastModel();

  const prompt = CREATIVE_DIRECTION_PROMPT
    .replace("{analysis}", JSON.stringify(analysis, null, 2))
    .replace("{visual_profile}", JSON.stringify(brandKit.visual_profile || {}, null, 2))
    .replace("{ad_guidance}", JSON.stringify(brandKit.ad_guidance || {}, null, 2))
    .replace("{canvas}", JSON.stringify(canvas, null, 2));

  try {
    const response = await model.invoke([
      new SystemMessage("You are an expert creative director. Output ONLY valid JSON."),
      new HumanMessage(prompt),
    ]);

    // Use robust JSON parser that handles nested objects correctly
    const creativeDirection = parseJsonFromResponse(response.content, "Creative direction");

    console.log(`[CreativeDir] Concept: ${creativeDirection.concept_type}, Energy: ${creativeDirection.energy_level}, Hero: ${creativeDirection.hero_strategy}`);
    console.log(`[CreativeDir] Background: ${creativeDirection.background_approach?.type || "clean"} / ${creativeDirection.background_approach?.style || "gradient"}`);

    return { creativeDirection };
  } catch (error) {
    console.error("[CreativeDir] Failed:", error.message);

    // Return sensible defaults based on brand type
    const isProductBrand = brandKit.business_type === "product" || brandKit.has_product_images;

    return {
      creativeDirection: {
        concept_type: context.promo_text ? "promo-centric" : "benefit-focused",
        concept_reasoning: "Default to benefit messaging",
        energy_level: "moderate",
        energy_reasoning: "Safe middle ground",
        design_approach: brandKit.visual_profile?.density === "minimal" ? "minimal" : "dynamic",
        design_reasoning: "Match brand density",
        lighting_direction: "top-left",
        lighting_reasoning: "Classic, professional lighting",
        hero_strategy: isProductBrand ? "product" : "typography-first",
        hero_reasoning: "Based on available assets",
        color_approach: {
          background_mood: "neutral",
          use_brand_colors: true,
          primary_application: "CTA and accents",
          accent_application: "Key text emphasis",
        },
        typography_direction: {
          headline_energy: "speak",
          hero_word_strategy: "last_word",
          size_variation: "moderate",
          recommended_techniques: ["tight_line_height", "mixed_colors", "shadow"],
          avoid_techniques: [],
          font_mood: "modern",
          shadow_style: "subtle",
          color_strategy: "accent_hero",
        },
        skip_elements: brandKit.visual_profile?.density === "minimal", // Skip for minimal designs
        element_suggestions: [],
        background_approach: {
          type: "clean",
          style: "gradient",
          contextual_elements: "soft professional lighting, clean color transitions",
          reasoning: "Default to clean gradient for versatility",
        },
        cohesion_notes: "Use consistent lighting and color temperature",
      },
    };
  }
}
