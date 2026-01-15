/**
 * AI Prompts for Ad Copy Generation
 * Uses Claude to generate ad copy and select appropriate layouts
 */

import { createFastModel } from "./models.js";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { LAYOUT_OPTIONS } from "@/services/masks/templates.js";
import { FONT_PERSONALITIES } from "@/lib/fonts.js";
import { parseJsonFromResponse } from "../ads/pipeline/utils/jsonParser";

// Get available font personality keys for the prompt
const FONT_PERSONALITY_KEYS = Object.keys(FONT_PERSONALITIES);

/**
 * System prompt for ad copy generation - FOCUSED ON ABSTRACT ART
 */
const AD_COPY_SYSTEM_PROMPT = `You are an expert advertising copywriter and ARTISTIC visual director.
Given information about a business and what they're promoting, create compelling ad copy and CREATIVE visual direction.

CRITICAL: The background must be ABSTRACT and ARTISTIC - NOT a literal product photo or stock image!
Think: graphic design poster, art print, illustrated backdrop - NOT product photography.

Your task:
1. Write a punchy headline (3-7 words, impactful)
2. Write a supporting subhead (5-12 words, adds context)
3. Write a call-to-action (2-4 words, action-oriented)
4. Choose the best layout template
5. Describe an ABSTRACT visual direction for the background (NOT the product!)
6. Suggest a font personality that matches the brand vibe

Available layouts:
${LAYOUT_OPTIONS.map((l) => `- ${l.key}: ${l.description}`).join("\n")}

Guidelines for COPY:
- Headlines should be bold and memorable
- Match the brand's voice and personality
- CTA should create urgency or curiosity
- Avoid clichés and generic marketing speak

Guidelines for VISUAL DIRECTION - MUST BE ABSTRACT:
Create artistic, stylized backgrounds that evoke the FEELING of the brand, not literal product images.

Think of these as art styles:
- 70s groovy: wavy lines, warm sunset gradients, retro curves, funky patterns
- Hand-drawn: sketch lines, watercolor washes, paper texture, doodles
- Geometric: bold shapes, pattern overlays, structured grids, bauhaus
- Organic: flowing curves, nature-inspired shapes, soft gradients, botanical silhouettes
- Retro-futuristic: neon accents, chrome effects, vapor wave colors, gradients
- Collage: paper cutouts, layered textures, mixed media feel, scrapbook
- Minimalist: single bold color, subtle texture, negative space, simple shapes
- Memphis: playful shapes, confetti, bold colors, 80s pop

USE the brand's colors as the PRIMARY palette - mention them explicitly!
Example: "warm coral and cream palette" not just "warm colors"

AVOID these (too literal/boring):
- "dog bed on white background" (product photo - NEVER DO THIS)
- "professional office setting" (corporate stock)
- "clean minimal gradient" (Microsoft Teams / Zoom background)
- "realistic [anything]" (we want stylized/artistic)
- Any literal interpretation of the product being sold

GOOD examples of abstract backgrounds:
- "70s sunset gradient with wavy coral and cream stripes, groovy retro curves flowing across"
- "hand-sketched playful doodles and swirls in warm orange tones, paper texture background"
- "bold geometric blocks in deep navy and coral, bauhaus-inspired composition with circles and squares"
- "soft watercolor wash in warm earth tones, organic flowing shapes with botanical silhouettes"
- "memphis-style floating shapes with coral accents on cream background, confetti scattered"
- "retro-futuristic neon glow with teal and pink gradients, vapor wave aesthetic"

Available font personalities:
${FONT_PERSONALITY_KEYS.map((k) => `- "${k}"`).join("\n")}

Match font to brand vibe:
- Playful/fun brand → "retro-funky", "playful-bouncy", "hand-drawn"
- Professional/corporate → "modern-clean", "bold-display"
- Luxury/elegant → "elegant-serif", "script-casual"
- Friendly/approachable → "friendly-rounded"

Output valid JSON only:
{
  "headline": "Your Headline Here",
  "subhead": "Supporting text that adds context",
  "cta": "Shop Now",
  "layout": "text-top-hero-bottom",
  "visualDirection": "70s sunset gradient with wavy coral and cream stripes, groovy retro curves flowing across, abstract artistic background",
  "fontPersonality": "retro-funky"
}`;

/**
 * Build the user prompt from brand context and ad context
 */
function buildUserPrompt({ brandContext, adContext, format }) {
  const parts = [];

  if (brandContext?.business_name) {
    parts.push(`Business: ${brandContext.business_name}`);
  }

  if (brandContext?.industry) {
    parts.push(`Industry: ${brandContext.industry}`);
  }

  if (brandContext?.business_description) {
    parts.push(`About: ${brandContext.business_description}`);
  }

  if (brandContext?.target_audience) {
    parts.push(`Audience: ${brandContext.target_audience}`);
  }

  // Brand voice - important for visual direction
  if (brandContext?.brand_voice?.length > 0) {
    const voiceTraits = brandContext.brand_voice
      .slice(0, 3)
      .map((v) => `${v.trait} (${v.value}%)`)
      .join(", ");
    parts.push(`Voice/Personality: ${voiceTraits}`);
  }

  // Brand colors - CRITICAL for the visual direction
  if (brandContext?.brand_colors?.length > 0) {
    const colors = brandContext.brand_colors
      .slice(0, 4)
      .map((c) => `${c.name || c.role}: ${c.hex}`)
      .join(", ");
    parts.push(`Brand Colors (USE THESE in the visual direction!): ${colors}`);
  }

  parts.push("");
  parts.push(`Ad Format: ${format || "square"}`);
  parts.push("");
  parts.push(`What to promote: ${adContext}`);
  parts.push("");
  parts.push("Remember: Create an ABSTRACT artistic background, NOT a product photo!");

  return parts.join("\n");
}

/**
 * Generate ad copy and layout using Claude
 * @param {Object} options
 * @param {Object} options.brandContext - Brand kit data
 * @param {string} options.adContext - What the ad is promoting
 * @param {string} options.format - Ad format (square, portrait, wide)
 * @returns {Promise<Object>} Generated copy, layout, visual direction, and font personality
 */
export async function generateAdCopy({ brandContext, adContext, format = "square" }) {
  const model = createFastModel();

  const userPrompt = buildUserPrompt({ brandContext, adContext, format });

  const response = await model.invoke([
    new SystemMessage(AD_COPY_SYSTEM_PROMPT),
    new HumanMessage(userPrompt),
  ]);

  try {
    // Use robust JSON parser that handles nested objects correctly
    const result = parseJsonFromResponse(response.content, "Ad copy generation");

    // Validate required fields
    if (!result.headline || !result.layout || !result.visualDirection) {
      throw new Error("Missing required fields in response");
    }

    // Validate layout is a known template
    const validLayouts = LAYOUT_OPTIONS.map((l) => l.key);
    if (!validLayouts.includes(result.layout)) {
      console.warn(`Invalid layout "${result.layout}", defaulting to text-top-hero-bottom`);
      result.layout = "text-top-hero-bottom";
    }

    // Validate font personality
    const validFonts = FONT_PERSONALITY_KEYS;
    if (!validFonts.includes(result.fontPersonality)) {
      console.warn(`Invalid fontPersonality "${result.fontPersonality}", defaulting to modern-clean`);
      result.fontPersonality = "modern-clean";
    }

    return {
      headline: result.headline,
      subhead: result.subhead || "",
      cta: result.cta || "Learn More",
      layout: result.layout,
      visualDirection: result.visualDirection,
      fontPersonality: result.fontPersonality || "modern-clean",
    };
  } catch (error) {
    console.error("Failed to parse ad copy response:", error);

    // Return sensible defaults with abstract visual direction
    return {
      headline: "Your Message Here",
      subhead: "Add your supporting text",
      cta: "Learn More",
      layout: "text-top-hero-bottom",
      visualDirection:
        "Bold abstract geometric shapes with vibrant gradient mesh, dynamic composition with floating 3D elements, artistic stylized background",
      fontPersonality: "modern-clean",
    };
  }
}
