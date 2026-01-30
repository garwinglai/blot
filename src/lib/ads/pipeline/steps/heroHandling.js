/**
 * Step 5: Hero Handling
 *
 * Determines and prepares the hero image:
 * - If product images exist: use best product image
 * - If no product but can generate: AI-generate appropriate hero
 * - If typography-first: skip hero, text becomes dominant
 */

import { createChatModel } from "@/lib/ai/models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { safeJsonParse } from "../utils/jsonParser";

/**
 * Hero type definitions
 */
const HERO_TYPES = {
  PRODUCT: "product",         // Use existing product image
  AI_GENERATED: "ai-generated", // Generate with AI (Phase 3)
  TYPOGRAPHY: "typography",    // No hero, text is the focus
  LOGO: "logo",               // Use logo as hero (for service brands)
};

/**
 * Prompt for selecting best product image
 */
const PRODUCT_SELECTION_PROMPT = `Select the BEST product image for this ad.

## Available Product Images:
{product_images}

## Ad Context:
- Product Focus: {product_focus}
- Brand: {brand_name}
- Goal: {ad_goal}

## Selection Criteria:
1. If product_focus specified, prioritize matching products
2. Prefer "studio" photography style (clean backgrounds)
3. Prefer higher relevance scores
4. Prefer images already background-removed (nobg = true)
5. Consider product visibility and composition

## Output JSON:
{
  "selected_index": number (0-based index),
  "selection_reasoning": "why this image is best",
  "needs_processing": {
    "background_removal": boolean,
    "enhancement": boolean
  }
}`;

/**
 * Handle hero image selection/generation
 * @param {Object} context - Pipeline context
 * @returns {Promise<Object>} Hero data
 */
export async function handleHero(context) {
  const {
    creativeDirection,
    analysis,
    brandKit,
    product_focus,
    ad_goal,
  } = context;

  const heroStrategy = creativeDirection.hero_strategy;

  console.log(`[Hero] Strategy: ${heroStrategy}`);

  // Typography-first: no hero needed
  if (heroStrategy === "typography-first") {
    return {
      hero: {
        type: HERO_TYPES.TYPOGRAPHY,
        image_url: null,
        needs_generation: false,
        notes: "Text-dominant layout, no hero image",
      },
    };
  }

  // Check for product images
  const productImages = getProductImages(brandKit);

  // Log when strategy doesn't match available assets
  if (productImages.length === 0 && heroStrategy === "product") {
    console.warn(`[Hero] Strategy is "product" but no product images found in ${brandKit.assets?.length || 0} assets`);
    console.warn(`[Hero] Asset categories: ${brandKit.assets?.map(a => a.asset_category).filter(Boolean).join(", ") || "none"}`);
  }

  if (productImages.length > 0 && heroStrategy === "product") {
    // Select best product image
    const selection = await selectBestProductImage(
      productImages,
      product_focus,
      brandKit.business_name,
      ad_goal
    );

    return {
      hero: {
        type: HERO_TYPES.PRODUCT,
        image_url: selection.image_url,
        image_data: selection.image_data,
        needs_background_removal: selection.needs_processing?.background_removal || false,
        needs_enhancement: selection.needs_processing?.enhancement || false,
        selection_reasoning: selection.reasoning,
      },
    };
  }

  // No product images - determine if we should generate
  if (heroStrategy === "ai-generated") {
    const generationSpec = getHeroGenerationSpec(analysis, creativeDirection);

    return {
      hero: {
        type: HERO_TYPES.AI_GENERATED,
        image_url: null,
        needs_generation: true,
        generation_spec: generationSpec,
        notes: "Will be generated in Phase 3",
      },
    };
  }

  // Fallback: use logo or typography
  if (brandKit.logo_url) {
    return {
      hero: {
        type: HERO_TYPES.LOGO,
        image_url: brandKit.logo_url,
        needs_generation: false,
        notes: "Using logo as hero for service brand",
      },
    };
  }

  // Last resort: typography-first
  return {
    hero: {
      type: HERO_TYPES.TYPOGRAPHY,
      image_url: null,
      needs_generation: false,
      notes: "No assets available, using typography-first approach",
    },
  };
}

/**
 * Get product images from brand kit
 * Prioritizes actual "product" category images over "lifestyle"/"hero" images
 */
function getProductImages(brandKit) {
  const productImages = [];
  const fallbackImages = [];  // lifestyle, hero - only used if no product images

  // Check assets for product images
  if (brandKit.assets) {
    for (const asset of brandKit.assets) {
      // Skip assets without URLs
      if (!asset.public_url) {
        console.warn(`[Hero] Asset "${asset.file_name}" (${asset.id}) has no URL, skipping`);
        continue;
      }

      const imageData = {
        url: asset.public_url,
        nobg_url: null,  // Background removal not currently stored in DB
        category: asset.asset_category || "product",
        quality: asset.resolution_score > 70 ? "high" : asset.resolution_score > 40 ? "medium" : "low",
        relevance: asset.resolution_score || 50,  // Use resolution as proxy for relevance
        description: asset.description || null,
        photography_style: null,  // Not tracked in DB
      };

      // Prioritize actual product images over lifestyle/hero
      if (asset.asset_category === "product") {
        productImages.push(imageData);
      } else if (asset.asset_category === "lifestyle" || asset.asset_category === "hero") {
        fallbackImages.push(imageData);
      }
    }
  }

  // Return product images if available, otherwise fall back to lifestyle/hero
  if (productImages.length > 0) {
    console.log(`[Hero] Found ${productImages.length} product images, prioritizing over ${fallbackImages.length} lifestyle/hero images`);
    return productImages;
  }

  if (fallbackImages.length > 0) {
    console.log(`[Hero] No product images found, using ${fallbackImages.length} lifestyle/hero images as fallback`);
    return fallbackImages;
  }

  return [];
}

/**
 * Select the best product image using Claude
 */
async function selectBestProductImage(images, productFocus, brandName, adGoal) {
  // If only one image, use it
  if (images.length === 1) {
    const img = images[0];
    return {
      image_url: img.nobg_url || img.url,
      image_data: img,
      reasoning: "Only product image available",
      needs_processing: {
        background_removal: !img.nobg_url && img.photography_style !== "studio",
        enhancement: img.quality === "low",
      },
    };
  }

  // Use Claude to select best image
  const model = createChatModel();

  const prompt = PRODUCT_SELECTION_PROMPT
    .replace("{product_images}", JSON.stringify(images.map((img, i) => ({
      index: i,
      category: img.category,
      quality: img.quality,
      relevance: img.relevance,
      description: img.description,
      photography_style: img.photography_style,
      has_nobg: !!img.nobg_url,
    })), null, 2))
    .replace("{product_focus}", productFocus || "none specified")
    .replace("{brand_name}", brandName || "Brand")
    .replace("{ad_goal}", adGoal || "awareness");

  try {
    const response = await model.invoke([
      new SystemMessage("Select the best product image. Output ONLY valid JSON."),
      new HumanMessage(prompt),
    ]);

    // Use safe JSON parser that handles failures gracefully
    const selection = safeJsonParse(response.content, null, "Hero selection");
    if (selection) {
      const selectedImage = images[selection.selected_index] || images[0];

      return {
        image_url: selectedImage.nobg_url || selectedImage.url,
        image_data: selectedImage,
        reasoning: selection.selection_reasoning,
        needs_processing: selection.needs_processing,
      };
    }
  } catch (error) {
    console.error("[Hero] Selection failed:", error.message);
  }

  // Fallback: select highest relevance
  const sorted = [...images].sort((a, b) => (b.relevance || 0) - (a.relevance || 0));
  const best = sorted[0];

  return {
    image_url: best.nobg_url || best.url,
    image_data: best,
    reasoning: "Selected highest relevance image",
    needs_processing: {
      background_removal: !best.nobg_url,
      enhancement: false,
    },
  };
}

/**
 * Get specification for AI hero generation (used in Phase 3)
 */
function getHeroGenerationSpec(analysis, creativeDirection) {
  const businessType = analysis.brand_summary?.core_offering || "product";

  // Map business type to generation approach
  const generationApproaches = {
    food: {
      subject: "beautifully plated dish",
      style: "food photography, appetizing, professional lighting",
      negative: "hands, people, text, logos",
    },
    fitness: {
      subject: "fitness equipment or workout scene",
      style: "dynamic, energetic, athletic lifestyle",
      negative: "faces, text, logos, brands",
    },
    skincare: {
      subject: "skincare products with natural elements",
      style: "clean, minimalist, luxury beauty",
      negative: "faces, text, logos",
    },
    tech: {
      subject: "abstract technology visualization",
      style: "futuristic, clean, digital",
      negative: "text, logos, specific brands",
    },
    default: {
      subject: "abstract brand visualization",
      style: "professional, modern, clean",
      negative: "text, logos, faces",
    },
  };

  // Find matching approach
  let approach = generationApproaches.default;
  for (const [key, value] of Object.entries(generationApproaches)) {
    if (businessType.toLowerCase().includes(key)) {
      approach = value;
      break;
    }
  }

  return {
    ...approach,
    lighting: creativeDirection.lighting_direction,
    color_mood: creativeDirection.color_approach?.background_mood || "neutral",
    energy: creativeDirection.energy_level,
  };
}
