/**
 * Visual Profile Analysis with Claude Vision
 *
 * Analyzes homepage screenshots to extract visual brand identity:
 * - Density (minimal/moderate/rich)
 * - Color scheme (light/dark/mixed)
 * - Layout tendency (centered/left-aligned/asymmetric/grid)
 * - Photography mood, typography feel, brand energy
 * - Recommended settings for ad generation
 */

import { ChatAnthropic } from "@langchain/anthropic";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { parseJsonFromResponse } from "../ads/pipeline/utils/jsonParser";

/**
 * Create a vision-capable model for screenshot analysis
 * Using Sonnet 4 for good vision + reasonable cost
 */
function createVisionModel() {
  return new ChatAnthropic({
    modelName: "claude-sonnet-4-20250514",
    temperature: 0.3,
    maxTokens: 2048,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
  });
}

/**
 * System prompt for visual profile extraction
 */
const VISUAL_PROFILE_PROMPT = `You are a visual design analyst extracting brand identity from a website screenshot.

Analyze this homepage screenshot and extract a VISUAL PROFILE that will guide ad generation.

## What to Analyze:

### 1. DENSITY - How visually busy is the design?
- "minimal": Lots of whitespace, few elements, clean and sparse
- "moderate": Balanced use of space, typical e-commerce or SaaS
- "rich": Dense with information, many elements, visually busy

### 2. COLOR SCHEME - Overall light/dark tendency
- "light": Predominantly white/light backgrounds
- "dark": Predominantly dark/black backgrounds
- "mixed": Significant use of both light and dark

### 3. LAYOUT TENDENCY - How is content arranged?
- "centered": Content centered on page, symmetrical
- "left-aligned": Content flows from left, typical blog/content style
- "asymmetric": Intentionally unbalanced, creative/artistic layouts
- "grid": Clear grid structure, modular design

### 4. PHOTOGRAPHY MOOD (free-form description)
Describe the photography style you see:
- Lighting quality (soft, harsh, dramatic, natural, studio)
- Color temperature (warm, cool, neutral)
- Composition style (close-up, wide, lifestyle, product-focused)
- Overall feeling (professional, casual, editorial, raw)
Example: "warm natural light, soft shadows, lifestyle-focused, aspirational"

### 5. TYPOGRAPHY FEEL (free-form description)
Describe the typography choices:
- Weight tendency (light, regular, bold, mixed)
- Spacing (tight, normal, wide)
- Style (modern, traditional, playful, elegant)
- Case usage (uppercase headlines, mixed case, lowercase)
Example: "tight spacing, heavy weights for headlines, modern sans-serif, confident"

### 6. BRAND ENERGY (free-form description)
What feeling does this brand convey?
- Is it serious or playful?
- Luxury or accessible?
- Innovative or traditional?
- Confident or approachable?
Example: "playful but premium, confident without being arrogant, young and energetic"

### 7. COLOR USAGE (free-form description)
How are colors used in the design?
- What's primary vs accent?
- How bold are the color choices?
- How do they use neutrals?
Example: "primary teal for CTAs and accents, cream/white backgrounds, minimal color overall"

### 8. AD GUIDANCE - Based on what you see, recommend:
- recommended_ad_density: "minimal" | "moderate" | "rich" (match the brand)
- recommended_text_integration: "subtle" | "bold" | "dominant" (how prominent should text be)
- lighting_preference: "soft" | "dramatic" | "natural" | "studio"

Output ONLY valid JSON:
{
  "density": "minimal" | "moderate" | "rich",
  "color_scheme": "light" | "dark" | "mixed",
  "layout_tendency": "centered" | "left-aligned" | "asymmetric" | "grid",
  "photography_mood": "description string",
  "typography_feel": "description string",
  "brand_energy": "description string",
  "color_usage": "description string",
  "ad_guidance": {
    "recommended_ad_density": "minimal" | "moderate" | "rich",
    "recommended_text_integration": "subtle" | "bold" | "dominant",
    "lighting_preference": "soft" | "dramatic" | "natural" | "studio"
  },
  "notable_elements": ["list", "of", "interesting", "visual", "elements"],
  "confidence": "high" | "medium" | "low"
}`;

/**
 * Analyze a homepage screenshot to extract visual profile
 *
 * @param {string} screenshotUrl - URL to the screenshot image
 * @param {object} context - Additional context
 * @param {string} context.business_name - Business name
 * @param {string} context.business_type - Business type (product, saas, etc.)
 * @returns {Promise<object>} Visual profile data
 */
export async function analyzeVisualProfile(screenshotUrl, context = {}) {
  if (!screenshotUrl) {
    console.warn("[VisualProfile] No screenshot URL provided");
    return getDefaultVisualProfile();
  }

  console.log(`[VisualProfile] Analyzing screenshot for ${context.business_name || "unknown business"}`);

  try {
    const model = createVisionModel();

    const contextText = context.business_name
      ? `Business: ${context.business_name}\nType: ${context.business_type || "unknown"}\n\n`
      : "";

    const response = await model.invoke([
      new SystemMessage(VISUAL_PROFILE_PROMPT),
      new HumanMessage({
        content: [
          {
            type: "text",
            text: `${contextText}Analyze this homepage screenshot and extract the visual profile.`,
          },
          {
            type: "image_url",
            image_url: { url: screenshotUrl },
          },
        ],
      }),
    ]);

    // Use robust JSON parser that handles nested objects correctly
    const profile = parseJsonFromResponse(response.content, "Visual profile");

    // Validate required fields
    const requiredFields = ["density", "color_scheme", "layout_tendency"];
    for (const field of requiredFields) {
      if (!profile[field]) {
        console.warn(`[VisualProfile] Missing field: ${field}`);
        profile[field] = getDefaultVisualProfile()[field];
      }
    }

    // Ensure ad_guidance exists
    if (!profile.ad_guidance) {
      profile.ad_guidance = {
        recommended_ad_density: profile.density || "moderate",
        recommended_text_integration: "bold",
        lighting_preference: "soft",
      };
    }

    console.log(`[VisualProfile] Analysis complete: ${profile.density} density, ${profile.color_scheme} scheme, ${profile.brand_energy?.slice(0, 50)}...`);

    return profile;
  } catch (error) {
    console.error("[VisualProfile] Analysis failed:", error.message);
    return getDefaultVisualProfile();
  }
}

/**
 * Get default visual profile when analysis fails
 */
function getDefaultVisualProfile() {
  return {
    density: "moderate",
    color_scheme: "light",
    layout_tendency: "centered",
    photography_mood: "professional, clean lighting",
    typography_feel: "modern sans-serif, clean",
    brand_energy: "professional and approachable",
    color_usage: "neutral backgrounds with accent colors",
    ad_guidance: {
      recommended_ad_density: "moderate",
      recommended_text_integration: "bold",
      lighting_preference: "soft",
    },
    notable_elements: [],
    confidence: "low",
  };
}

/**
 * Combine visual profile with branding data to create ad guidance
 *
 * @param {object} visualProfile - From analyzeVisualProfile
 * @param {object} branding - From Firecrawl branding extraction
 * @param {object} textAnalysis - From brand text analysis
 * @returns {object} Combined ad guidance for generation
 */
export function computeAdGuidance(visualProfile, branding, textAnalysis) {
  const guidance = {
    // Visual density and approach
    ad_density: visualProfile?.ad_guidance?.recommended_ad_density || "moderate",
    text_integration: visualProfile?.ad_guidance?.recommended_text_integration || "bold",
    lighting_preference: visualProfile?.ad_guidance?.lighting_preference || "soft",

    // Color preferences (combine visual analysis with extracted colors)
    color_temperature: visualProfile?.photography_mood?.includes("warm")
      ? "warm"
      : visualProfile?.photography_mood?.includes("cool")
        ? "cool"
        : "neutral",

    // Typography guidance
    typography_density: visualProfile?.typography_feel?.includes("tight") ? "tight" : "normal",
    typography_weight: visualProfile?.typography_feel?.includes("heavy") ||
      visualProfile?.typography_feel?.includes("bold")
      ? "bold"
      : "normal",

    // Energy and tone
    brand_energy: visualProfile?.brand_energy || "professional",
    playfulness: visualProfile?.brand_energy?.includes("playful") ? "high" : "low",
    premium_feel: visualProfile?.brand_energy?.includes("premium") ||
      visualProfile?.brand_energy?.includes("luxury")
      ? "high"
      : "moderate",

    // Copy tone (from text analysis)
    voice_tone: textAnalysis?.voice?.tone || "professional",
    voice_style: textAnalysis?.voice?.style || "direct",
  };

  return guidance;
}
