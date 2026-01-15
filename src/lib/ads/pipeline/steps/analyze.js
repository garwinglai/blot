/**
 * Step 1: Analyze Request
 *
 * Interprets the brand kit and user request to understand:
 * - What makes this brand unique
 * - What assets are available (products, images, etc.)
 * - What the user is trying to achieve
 * - Key constraints and opportunities
 */

import { createFastModel } from "@/lib/ai/models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { parseJsonFromResponse } from "../utils/jsonParser";

const ANALYSIS_PROMPT = `You are analyzing a brand kit and ad request to prepare for ad generation.

Your task is to understand:
1. What makes this brand UNIQUE (not generic observations)
2. What ASSETS are available and their quality
3. What the user's GOAL is and how to achieve it
4. Key OPPORTUNITIES for creative direction

## Brand Kit Data:
{brand_kit}

## Request:
- Ad Goal: {ad_goal}
- Platform: {platform}
- Format: {format}
- Product Focus: {product_focus}
- Promo Text: {promo_text}
- Custom Instructions: {custom_instructions}

## Output JSON:
{
  "brand_summary": {
    "name": "string",
    "core_offering": "what they sell/do in 5-10 words",
    "unique_angle": "what makes them different from competitors",
    "target_audience": "who they're selling to",
    "brand_personality": ["3-5 adjectives"]
  },
  "available_assets": {
    "has_product_images": boolean,
    "product_image_quality": "high" | "medium" | "low" | "none",
    "has_logo": boolean,
    "logo_style": "wordmark" | "icon" | "combined" | "none",
    "has_brand_colors": boolean,
    "primary_color": "#hex or null",
    "accent_color": "#hex or null",
    "photography_style": "studio" | "lifestyle" | "editorial" | "none"
  },
  "goal_analysis": {
    "primary_objective": "what this ad needs to accomplish",
    "key_message": "the one thing viewers should remember",
    "call_to_action": "what viewers should do next",
    "urgency_level": "low" | "medium" | "high"
  },
  "creative_opportunities": [
    "3-5 specific opportunities based on brand + goal"
  ],
  "constraints": [
    "any limitations or things to avoid"
  ],
  "recommended_approach": "one sentence describing the best approach"
}

Be SPECIFIC to this brand. Avoid generic observations like "professional" or "high-quality".`;

/**
 * Analyze the brand kit and request
 * @param {Object} context - Pipeline context
 * @returns {Promise<Object>} Analysis result
 */
export async function analyzeRequest(context) {
  const {
    brandKit,
    ad_goal,
    platform,
    format,
    product_focus,
    promo_text,
    custom_instructions,
  } = context;

  const model = createFastModel();

  // Build brand kit summary for prompt
  const brandKitSummary = {
    business_name: brandKit.business_name,
    business_type: brandKit.business_type,
    industry: brandKit.industry,
    tagline: brandKit.tagline,
    value_proposition: brandKit.value_proposition,
    colors: brandKit.colors,
    visual_profile: brandKit.visual_profile,
    ad_guidance: brandKit.ad_guidance,
    voice: brandKit.voice,
    has_product_images: brandKit.has_product_images,
    photography_style: brandKit.photography_style,
    product_count: brandKit.products?.length || 0,
    asset_count: brandKit.assets?.length || 0,
  };

  const prompt = ANALYSIS_PROMPT
    .replace("{brand_kit}", JSON.stringify(brandKitSummary, null, 2))
    .replace("{ad_goal}", ad_goal || "awareness")
    .replace("{platform}", platform || "instagram")
    .replace("{format}", format || "square")
    .replace("{product_focus}", product_focus || "none specified")
    .replace("{promo_text}", promo_text || "none")
    .replace("{custom_instructions}", custom_instructions || "none");

  try {
    const response = await model.invoke([
      new SystemMessage("You are an expert ad strategist. Output ONLY valid JSON."),
      new HumanMessage(prompt),
    ]);

    // Use robust JSON parser that handles nested objects correctly
    const analysis = parseJsonFromResponse(response.content, "Request analysis");

    console.log(`[Analyze] Brand: ${analysis.brand_summary?.name}, Approach: ${analysis.recommended_approach}`);

    return { analysis };
  } catch (error) {
    console.error("[Analyze] Failed:", error.message);

    // Return minimal analysis on failure
    return {
      analysis: {
        brand_summary: {
          name: brandKit.business_name || "Brand",
          core_offering: brandKit.value_proposition || "Products/Services",
          unique_angle: "Quality and value",
          target_audience: "General consumers",
          brand_personality: ["professional", "reliable"],
        },
        available_assets: {
          has_product_images: brandKit.has_product_images || false,
          product_image_quality: brandKit.has_product_images ? "medium" : "none",
          has_logo: !!brandKit.logo_url,
          logo_style: brandKit.logo_url ? "combined" : "none",
          has_brand_colors: brandKit.colors?.length > 0,
          primary_color: brandKit.colors?.[0] || null,
          accent_color: brandKit.colors?.[1] || null,
          photography_style: brandKit.photography_style || "none",
        },
        goal_analysis: {
          primary_objective: `Drive ${ad_goal || "awareness"}`,
          key_message: brandKit.tagline || brandKit.value_proposition || "Discover our products",
          call_to_action: "Learn more",
          urgency_level: promo_text ? "high" : "low",
        },
        creative_opportunities: ["Focus on brand strengths"],
        constraints: [],
        recommended_approach: "Clean, professional presentation",
      },
    };
  }
}
