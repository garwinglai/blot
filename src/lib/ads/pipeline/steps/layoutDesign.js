/**
 * Step 3: Layout Design
 *
 * Claude designs a CUSTOM layout (not template) based on:
 * - Brand's layout tendency from visual profile
 * - Product shape/orientation
 * - Creative direction decisions
 * - Canvas dimensions
 *
 * Output is precise positioning for all elements.
 *
 * Includes composition validation for:
 * - Rule of thirds alignment
 * - Golden ratio placement
 * - Visual balance across quadrants
 * - Negative space distribution
 */

import { createFastModel } from "@/lib/ai/models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { validateComposition } from "../cohesion/compositionValidation";
import { parseJsonFromResponse } from "../utils/jsonParser";

const LAYOUT_DESIGN_PROMPT = `You are designing a custom ad layout. NOT a template - a unique layout for THIS brand and goal.

## Creative Direction:
{creative_direction}

## Brand Analysis:
{analysis}

## Canvas Dimensions:
Width: {width}px
Height: {height}px
Aspect: {aspect}

## Hero Strategy: {hero_strategy}
## Has Product Images: {has_product_images}

## Design Principles:
1. HIERARCHY: Most important element should be instantly obvious
2. BREATHING ROOM: Don't crowd elements - whitespace is powerful
3. VISUAL FLOW: Guide the eye from hero → message → CTA
4. INTEGRATION: Text can overlap/interact with images
5. EDGE BLEEDS: Elements touching edges create depth

## CRITICAL: TEXT-PRODUCT INTEGRATION (YOU MUST CHOOSE ONE)

The "integration" field controls how headline text relates to the product image.
**You MUST explicitly set this field** - it creates the visual sophistication of professional ads.

### Integration Options Explained:

**"separate"** - Text and product occupy their own spaces
- USE WHEN: Product details must be fully visible, minimal/clean aesthetic, medical/technical products
- VISUAL: Text on one side, product on other (or top/bottom split)
- This is the SAFEST but also most BORING option - avoid overusing it

**"overlaps_product"** - Headline text partially overlaps the product edge
- USE WHEN: Bold/modern brands, short headlines (2-4 words), creating visual tension and energy
- VISUAL: Text extends into product space, creating depth and dynamism
- EXAMPLE: Nike "Just Do It" overlapping a shoe, Apple text crossing device edges
- REQUIRES: headline.z_index > product.z_index (text renders in front)

**"behind_product"** - Large text renders BEHIND the product
- USE WHEN: Premium/luxury brands, dramatic effect, hero word emphasis, fashion/lifestyle
- VISUAL: Big semi-transparent word behind product, headline above/below
- EXAMPLE: Large "COMFORT" at 60% opacity behind a mattress product
- REQUIRES: Populate text_behind_product array with specs (see below)

### Decision Guide:
| Brand Energy | Design Approach | Recommended Integration |
|--------------|-----------------|-------------------------|
| calm         | minimal         | separate                |
| moderate     | feature-focused | separate OR overlaps    |
| energetic    | bold            | overlaps_product        |
| premium      | luxury          | behind_product          |
| dynamic      | modern          | overlaps_product        |

### IMPORTANT - Avoid Boring Defaults:
- DO NOT always use "separate" - this creates generic, template-like ads
- For modern/bold brands, prefer "overlaps_product" for visual interest
- For premium brands, try "behind_product" for dramatic effect
- If the headline is SHORT (2-4 words), overlapping almost always looks better

## Depth for Visual Interest (IMPORTANT):
For background_elements, create visual depth by using BOTH depth values when you have 2+ elements:
- "far" elements: Blurred (blur: 6-12), lower opacity (0.3-0.6), often at edges/corners, z_index: 1-2
- "near" elements: Sharper (blur: 2-4), higher opacity (0.6-0.9), closer to product area, z_index: 2-3
Include at least one of each depth when using 2+ background elements - this creates parallax depth.
If element_suggestions from creative direction specify placement, map them:
- "far-background" → depth: "far"
- "near-product" → depth: "near"

## Your Task:
Design element positions using NORMALIZED COORDINATES (0.0 to 1.0):
- x, y = position of element anchor point
- anchor = where the position point sits on the element

## Output JSON:
{
  "layout_name": "descriptive name for this layout",
  "layout_reasoning": "why this layout works for this brand",

  "product": {
    "x": 0.0-1.0,
    "y": 0.0-1.0,
    "scale": 0.3-0.8,
    "anchor": "center" | "bottom-center" | "top-center",
    "rotation": 0,
    "z_index": 5
  },

  "headline": {
    "x": 0.0-1.0,
    "y": 0.0-1.0,
    "max_width": 0.3-0.9,
    "anchor": "top-left" | "top-center" | "center" | "bottom-left",
    "integration": "REQUIRED - choose: separate | overlaps_product | behind_product",
    "z_index": 6
  },

  "subhead": {
    "x": 0.0-1.0,
    "y": 0.0-1.0,
    "max_width": 0.3-0.7,
    "anchor": "top-left" | "center" | "bottom-left",
    "z_index": 7
  },

  "cta": {
    "x": 0.0-1.0,
    "y": 0.0-1.0,
    "style": "button" | "text-link" | "arrow",
    "anchor": "center" | "bottom-left" | "bottom-center",
    "z_index": 8
  },

  "logo": {
    "x": 0.0-1.0,
    "y": 0.0-1.0,
    "scale": 0.08-0.15,
    "anchor": "top-left" | "top-right" | "bottom-left" | "bottom-right",
    "z_index": 9
  },

  "promo_badge": {
    "enabled": boolean,
    "x": 0.0-1.0,
    "y": 0.0-1.0,
    "style": "circle" | "rectangle" | "ribbon",
    "anchor": "center",
    "z_index": 10
  },

  "background_elements": [
    {
      "type": "ingredient" | "particle" | "shape" | "texture",
      "depth": "far" | "near",
      "x": 0.0-1.0,
      "y": 0.0-1.0,
      "scale": 0.1-0.4,
      "blur": 4-12,
      "opacity": 0.3-0.8,
      "bleeds_edge": boolean,
      "z_index": 1-3
    }
  ],

  "text_behind_product": [
    // ONLY populate if integration="behind_product" - example:
    {
      "text": "HERO_WORD",  // Single impactful word from headline
      "x": 0.5,
      "y": 0.5,
      "font_size_ratio": 0.25,  // 25% of canvas width = BIG
      "opacity": 0.15,  // Semi-transparent (0.1-0.3)
      "color": "brand_primary",  // Use brand color
      "anchor": "center",
      "z_index": 2  // BEHIND product (product is z_index 5)
    }
  ],

  "composition_notes": "specific notes for the compositor"
}

## FINAL REMINDER:
- BE CREATIVE - don't always put text on left and product on right
- SET integration FIELD - it's what separates amateur from pro ads
- For bold/energetic brands, USE overlaps_product or behind_product
- SHORT headlines (2-4 words) look great overlapping the product edge`;

/**
 * Design a custom layout for the ad
 * @param {Object} context - Pipeline context
 * @returns {Promise<Object>} Layout specification
 */
export async function designLayout(context) {
  const {
    creativeDirection,
    analysis,
    canvas,
    brandKit,
    promo_text,
  } = context;

  const model = createFastModel();

  const prompt = LAYOUT_DESIGN_PROMPT
    .replace("{creative_direction}", JSON.stringify(creativeDirection, null, 2))
    .replace("{analysis}", JSON.stringify(analysis, null, 2))
    .replace("{width}", canvas.width)
    .replace("{height}", canvas.height)
    .replace("{aspect}", canvas.aspect)
    .replace("{hero_strategy}", creativeDirection.hero_strategy)
    .replace("{has_product_images}", analysis.available_assets?.has_product_images || false);

  try {
    const response = await model.invoke([
      new SystemMessage("You are an expert layout designer. Output ONLY valid JSON."),
      new HumanMessage(prompt),
    ]);

    // Use robust JSON parser that handles nested objects correctly
    let layout = parseJsonFromResponse(response.content, "Layout design");

    // Add promo badge if promo_text provided
    if (promo_text && !layout.promo_badge?.enabled) {
      layout.promo_badge = {
        enabled: true,
        x: 0.85,
        y: 0.15,
        style: "circle",
        anchor: "center",
        z_index: 10,
      };
    }

    // Validate and fix any missing required fields
    layout = validateLayout(layout, canvas);

    // Apply intelligent integration default if Claude didn't set it
    if (layout._integrationDefaulted && layout.headline) {
      const designApproach = creativeDirection?.design_approach || "dynamic";
      const energyLevel = creativeDirection?.energy_level || "moderate";

      if (designApproach === "bold" || energyLevel === "energetic") {
        layout.headline.integration = "overlaps_product";
        console.log("[Layout] Intelligent default: overlaps_product (bold/energetic design)");
      } else if (designApproach === "minimal" || energyLevel === "calm") {
        layout.headline.integration = "separate";
        console.log("[Layout] Intelligent default: separate (minimal/calm design)");
      } else {
        // For dynamic/moderate designs, add variety
        layout.headline.integration = Math.random() > 0.4 ? "overlaps_product" : "separate";
        console.log(`[Layout] Intelligent default: ${layout.headline.integration} (dynamic variety)`);
      }
      delete layout._integrationDefaulted;
    }

    // Run composition validation for design quality
    const compositionResult = validateComposition(layout, canvas);
    layout._compositionValidation = compositionResult;

    if (!compositionResult.passed) {
      console.log(`[Layout] Composition score: ${compositionResult.overallScore}/100 (below threshold)`);
      if (compositionResult.issues.length > 0) {
        console.log(`[Layout] Issues: ${compositionResult.issues.join(", ")}`);
      }
      // Apply composition fixes for common issues
      layout = applyCompositionFixes(layout, compositionResult, canvas);
    } else {
      console.log(`[Layout] Composition score: ${compositionResult.overallScore}/100 ✓`);
    }

    console.log(`[Layout] "${layout.layout_name}" - ${layout.background_elements?.length || 0} elements`);

    return { layout };
  } catch (error) {
    console.error("[Layout] Failed:", error.message);

    // Return a safe default layout
    return {
      layout: getDefaultLayout(canvas, creativeDirection, promo_text),
    };
  }
}

/**
 * Apply composition fixes based on validation issues
 * Adjusts element positions to improve visual composition
 */
function applyCompositionFixes(layout, validation, canvas) {
  const { checks } = validation;

  // Fix negative space issues - elements too close to edges
  if (checks.negativeSpace?.issues?.length > 0) {
    for (const issue of checks.negativeSpace.issues) {
      if (issue.includes("Product too close to")) {
        // Nudge product toward center
        if (layout.product) {
          if (issue.includes("left edge")) layout.product.x = Math.max(0.15, layout.product.x);
          if (issue.includes("right edge")) layout.product.x = Math.min(0.85, layout.product.x);
          if (issue.includes("top edge")) layout.product.y = Math.max(0.15, layout.product.y);
          if (issue.includes("bottom edge")) layout.product.y = Math.min(0.85, layout.product.y);
          console.log(`[Layout] Fixed: ${issue}`);
        }
      }
      if (issue.includes("Logo lacks edge margin")) {
        // Move logo slightly inward
        if (layout.logo) {
          layout.logo.x = layout.logo.x < 0.5 ? Math.max(0.08, layout.logo.x) : Math.min(0.92, layout.logo.x);
          layout.logo.y = layout.logo.y < 0.5 ? Math.max(0.08, layout.logo.y) : Math.min(0.92, layout.logo.y);
          console.log("[Layout] Fixed: Logo moved to safe margin");
        }
      }
    }
  }

  // Fix visual balance issues - weight concentrated in one quadrant
  if (checks.visualBalance?.issue) {
    const heavyQuadrant = checks.visualBalance.issue;
    if (heavyQuadrant.includes("top") && layout.product?.y < 0.4) {
      // Move product down to balance
      layout.product.y = Math.min(0.55, layout.product.y + 0.1);
      console.log("[Layout] Fixed: Adjusted product position for better balance");
    }
    if (heavyQuadrant.includes("bottom") && layout.product?.y > 0.6) {
      // Move product up to balance
      layout.product.y = Math.max(0.45, layout.product.y - 0.1);
      console.log("[Layout] Fixed: Adjusted product position for better balance");
    }
  }

  // If rule of thirds score is very low, try to align product to nearest third
  if (checks.ruleOfThirds?.score < 40 && layout.product) {
    const thirdsPoints = [1 / 3, 2 / 3];
    const currentX = layout.product.x;
    const currentY = layout.product.y;

    // Find nearest third line
    const nearestX = thirdsPoints.reduce((nearest, point) =>
      Math.abs(point - currentX) < Math.abs(nearest - currentX) ? point : nearest
    );
    const nearestY = thirdsPoints.reduce((nearest, point) =>
      Math.abs(point - currentY) < Math.abs(nearest - currentY) ? point : nearest
    );

    // Only adjust if reasonably close (within 0.15)
    if (Math.abs(nearestX - currentX) < 0.15) {
      layout.product.x = nearestX;
      console.log(`[Layout] Fixed: Aligned product X to rule of thirds (${nearestX.toFixed(2)})`);
    }
    if (Math.abs(nearestY - currentY) < 0.15) {
      layout.product.y = nearestY;
      console.log(`[Layout] Fixed: Aligned product Y to rule of thirds (${nearestY.toFixed(2)})`);
    }
  }

  // Re-validate after fixes
  const revalidation = validateComposition(layout, canvas);
  layout._compositionValidation = revalidation;
  console.log(`[Layout] After fixes: Composition score ${revalidation.overallScore}/100`);

  return layout;
}

/**
 * MED-1: Valid anchor values
 */
const VALID_ANCHORS = [
  "center", "top-left", "top-right", "top-center",
  "bottom-left", "bottom-right", "bottom-center",
];

/**
 * MED-1: Clamp a value to valid range
 */
function clampValue(value, min, max, fieldName) {
  if (typeof value !== "number" || isNaN(value)) {
    console.warn(`[Layout] Invalid ${fieldName}: ${value}, using min`);
    return min;
  }
  if (value < min || value > max) {
    console.warn(`[Layout] ${fieldName} ${value} out of range [${min}, ${max}], clamping`);
    return Math.max(min, Math.min(max, value));
  }
  return value;
}

/**
 * MED-1: Validate anchor value
 */
function validateAnchor(anchor, defaultAnchor = "center") {
  if (!VALID_ANCHORS.includes(anchor)) {
    console.warn(`[Layout] Invalid anchor "${anchor}", using "${defaultAnchor}"`);
    return defaultAnchor;
  }
  return anchor;
}

/**
 * MED-1: Validate element position spec
 * @param {Object} spec - Element spec from Claude
 * @param {string} elementName - Name for logging
 * @param {Object} defaults - Default values
 * @param {Object} options - Validation options
 * @param {boolean} options.requiresAnchor - Whether this element type uses anchor positioning
 */
function validateElementSpec(spec, elementName, defaults, options = {}) {
  const { requiresAnchor = true } = options;

  if (!spec) return defaults;

  const result = {
    ...defaults,
    ...spec,
    x: clampValue(spec.x ?? defaults.x, -0.2, 1.2, `${elementName}.x`),
    y: clampValue(spec.y ?? defaults.y, -0.2, 1.2, `${elementName}.y`),
    scale: spec.scale !== undefined
      ? clampValue(spec.scale, 0.05, 1.5, `${elementName}.scale`)
      : defaults.scale,
    z_index: spec.z_index !== undefined
      ? clampValue(spec.z_index, 0, 20, `${elementName}.z_index`)
      : defaults.z_index,
    rotation: spec.rotation !== undefined
      ? clampValue(spec.rotation, -180, 180, `${elementName}.rotation`)
      : (defaults.rotation ?? 0),
    max_width: spec.max_width !== undefined
      ? clampValue(spec.max_width, 0.1, 1.0, `${elementName}.max_width`)
      : defaults.max_width,
  };

  // Only validate anchor for elements that use anchor positioning
  if (requiresAnchor) {
    result.anchor = validateAnchor(spec.anchor, defaults.anchor || "center");
  }

  return result;
}

/**
 * Ensure background elements have depth variety for visual interest
 * If all elements have the same depth, intelligently reassign one using heuristics
 *
 * Heuristics for choosing which element should be "near":
 * - Smaller scale → more likely near (foreground objects appear smaller)
 * - Less blur → more likely near (foreground is sharper)
 * - Closer to center/product → more likely near
 * - NOT bleeding edge → more likely near (near elements rarely touch edges)
 *
 * @param {Array} elements - background_elements array
 * @param {Object} productSpec - product position for proximity calculation
 * @returns {Array} Elements with depth variety ensured
 */
function ensureDepthVariety(elements, productSpec) {
  if (!elements || elements.length < 2) {
    return elements; // Need at least 2 elements for variety
  }

  const depths = elements.map(e => e.depth || "far");
  const allSameDepth = depths.every(d => d === depths[0]);

  if (!allSameDepth) {
    // Log the depth distribution for visibility
    const farCount = depths.filter(d => d === "far").length;
    const nearCount = depths.filter(d => d === "near").length;
    console.log(`[Layout] Element depths: ${farCount} far, ${nearCount} near ✓`);
    return elements; // Already has variety
  }

  const currentDepth = depths[0] || "far";
  const targetDepth = currentDepth === "far" ? "near" : "far";

  console.log(`[Layout] All ${elements.length} elements are "${currentDepth}" depth, selecting one for "${targetDepth}"`);

  // Score each element for how suitable it is as a "near" element
  // Higher score = better candidate for "near"
  const scored = elements.map((elem, index) => {
    let nearScore = 0;

    // Smaller scale = more likely near (foreground objects appear smaller in frame)
    const scale = elem.scale || 0.2;
    if (scale < 0.2) nearScore += 3;
    else if (scale < 0.3) nearScore += 2;
    else if (scale < 0.4) nearScore += 1;

    // Less blur = more likely near (foreground is sharper)
    const blur = elem.blur || 0;
    if (blur < 4) nearScore += 3;
    else if (blur < 6) nearScore += 2;
    else if (blur < 8) nearScore += 1;

    // Higher opacity = more likely near (foreground is more prominent)
    const opacity = elem.opacity || 1;
    if (opacity > 0.7) nearScore += 2;
    else if (opacity > 0.5) nearScore += 1;

    // Not bleeding edge = more likely near (near elements rarely touch canvas edges)
    if (!elem.bleeds_edge) nearScore += 2;

    // Closer to product position = more likely near
    if (productSpec) {
      const productX = productSpec.x || 0.5;
      const productY = productSpec.y || 0.5;
      const elemX = elem.x || 0.5;
      const elemY = elem.y || 0.5;
      const distance = Math.sqrt(Math.pow(elemX - productX, 2) + Math.pow(elemY - productY, 2));

      if (distance < 0.3) nearScore += 3;
      else if (distance < 0.5) nearScore += 1;
    }

    // Higher z_index = more likely near (already positioned forward)
    const zIndex = elem.z_index || 1;
    if (zIndex >= 3) nearScore += 2;
    else if (zIndex >= 2) nearScore += 1;

    return { index, nearScore, elem };
  });

  // Sort by score - highest score is best candidate for "near"
  scored.sort((a, b) => b.nearScore - a.nearScore);

  // Determine which element to change based on target depth
  let candidateIndex;
  if (targetDepth === "near") {
    // Need a "near" element - pick the one with highest nearScore
    candidateIndex = scored[0].index;
  } else {
    // Need a "far" element - pick the one with lowest nearScore (least suitable for near)
    candidateIndex = scored[scored.length - 1].index;
  }

  // Apply the change
  const candidate = elements[candidateIndex];
  const oldDepth = candidate.depth || "far";
  candidate.depth = targetDepth;

  // Adjust blur and opacity to match new depth
  if (targetDepth === "near") {
    // Make it sharper and more prominent
    candidate.blur = Math.min(candidate.blur || 8, 4);
    candidate.opacity = Math.max(candidate.opacity || 0.5, 0.7);
    candidate.z_index = Math.max(candidate.z_index || 1, 2);
  } else {
    // Make it blurrier and more subtle
    candidate.blur = Math.max(candidate.blur || 2, 6);
    candidate.opacity = Math.min(candidate.opacity || 0.8, 0.6);
    candidate.z_index = Math.min(candidate.z_index || 3, 2);
  }

  console.log(
    `[Layout] Changed element "${candidate.type || 'unknown'}" from "${oldDepth}" to "${targetDepth}" depth ` +
    `(score: ${scored.find(s => s.index === candidateIndex).nearScore}, ` +
    `blur: ${candidate.blur}, opacity: ${candidate.opacity.toFixed(1)})`
  );

  return elements;
}

/**
 * Validate layout and fill in missing fields
 * MED-1: Now includes bounds validation for all values
 */
function validateLayout(layout, canvas) {
  // Ensure all required sections exist with defaults AND validate bounds
  layout.product = validateElementSpec(layout.product, "product", {
    x: 0.6, y: 0.5, scale: 0.5, anchor: "center", rotation: 0, z_index: 5,
  });

  layout.headline = validateElementSpec(layout.headline, "headline", {
    x: 0.08, y: 0.15, max_width: 0.5, anchor: "top-left", z_index: 6,
  });
  // Handle integration field with intelligent defaults based on design approach
  if (layout.headline && !layout.headline.integration) {
    // Claude should have set this - log warning
    console.warn("[Layout] Integration field missing - Claude should have chosen one");
    // Default based on layout context (passed separately to allow design-aware defaulting)
    layout.headline.integration = "separate";
    layout._integrationDefaulted = true;  // Flag for later intelligent override
  }

  // Validate subhead element (Issue 1 fix - was missing validation)
  layout.subhead = validateElementSpec(layout.subhead, "subhead", {
    x: 0.08, y: 0.65, max_width: 0.4, anchor: "top-left", z_index: 7,
  });

  layout.cta = validateElementSpec(layout.cta, "cta", {
    x: 0.08, y: 0.85, anchor: "bottom-left", z_index: 8,
  });
  // Preserve style field
  if (layout.cta && !layout.cta.style) {
    layout.cta.style = "button";
  }

  layout.logo = validateElementSpec(layout.logo, "logo", {
    x: 0.92, y: 0.08, scale: 0.1, anchor: "top-right", z_index: 9,
  });

  if (!layout.background_elements) {
    layout.background_elements = [];
  } else {
    // Validate each background element (no anchor needed - uses direct x,y positioning)
    layout.background_elements = layout.background_elements.map((elem, i) =>
      validateElementSpec(elem, `background_element[${i}]`, {
        x: 0.5, y: 0.5, scale: 0.2, z_index: 1, blur: 0, opacity: 1,
      }, { requiresAnchor: false })
    );

    // Ensure depth variety for visual interest (parallax effect)
    layout.background_elements = ensureDepthVariety(layout.background_elements, layout.product);
  }

  if (!layout.text_behind_product) {
    layout.text_behind_product = [];
  }

  return layout;
}

/**
 * Get a balanced centered layout for minimal/feature-focused designs
 * @param {Object} canvas - Canvas dimensions
 * @param {Object} _creativeDirection - Creative direction (unused, kept for signature consistency)
 * @param {string} promo_text - Promo text if any
 */
function getBalancedLayout(canvas, _creativeDirection, promo_text) {
  const isPortrait = canvas.height > canvas.width;

  return {
    layout_name: "Balanced Centered",
    layout_reasoning: "Clean centered layout with balanced visual weight",

    product: {
      x: 0.5,
      y: isPortrait ? 0.45 : 0.5,
      scale: 0.45,
      anchor: "center",
      rotation: 0,
      z_index: 5,
    },

    headline: {
      x: 0.5,
      y: isPortrait ? 0.08 : 0.1,
      max_width: 0.85,
      anchor: "top-center",
      integration: "separate",
      z_index: 6,
    },

    subhead: {
      x: 0.5,
      y: isPortrait ? 0.82 : 0.78,
      max_width: 0.75,
      anchor: "top-center",
      z_index: 7,
    },

    cta: {
      x: 0.5,
      y: isPortrait ? 0.92 : 0.88,
      style: "button",
      anchor: "bottom-center",
      z_index: 8,
    },

    logo: {
      x: 0.5,
      y: 0.96,
      scale: 0.08,
      anchor: "bottom-center",
      z_index: 9,
    },

    promo_badge: {
      enabled: !!promo_text,
      x: 0.85,
      y: 0.15,
      style: "circle",
      anchor: "center",
      z_index: 10,
    },

    background_elements: [], // Minimal design = no floating elements
    text_behind_product: [],
    composition_notes: "Balanced centered layout for clean minimal designs",
  };
}

/**
 * Get an overlapping modern layout for bold/energetic designs
 * Text overlaps product edge for visual tension and dynamism
 * @param {Object} canvas - Canvas dimensions
 * @param {Object} _creativeDirection - Creative direction
 * @param {string} promo_text - Promo text if any
 */
function getOverlappingLayout(canvas, _creativeDirection, promo_text) {
  const isPortrait = canvas.height > canvas.width;

  return {
    layout_name: "Overlapping Modern",
    layout_reasoning: "Text overlaps product edge for modern, bold aesthetic with visual tension",

    product: {
      x: isPortrait ? 0.5 : 0.55,
      y: 0.5,
      scale: 0.5,
      anchor: "center",
      rotation: 0,
      z_index: 5,
    },

    headline: {
      x: isPortrait ? 0.5 : 0.35,
      y: isPortrait ? 0.18 : 0.25,
      max_width: isPortrait ? 0.85 : 0.55,
      anchor: isPortrait ? "top-center" : "center-left",
      integration: "overlaps_product",  // KEY: Text overlaps product for visual interest
      z_index: 6,
    },

    subhead: {
      x: isPortrait ? 0.5 : 0.35,
      y: isPortrait ? 0.8 : 0.75,
      max_width: isPortrait ? 0.7 : 0.45,
      anchor: isPortrait ? "top-center" : "center-left",
      z_index: 7,
    },

    cta: {
      x: isPortrait ? 0.5 : 0.35,
      y: isPortrait ? 0.92 : 0.88,
      style: "button",
      anchor: isPortrait ? "bottom-center" : "center-left",
      z_index: 8,
    },

    logo: {
      x: 0.92,
      y: 0.08,
      scale: 0.08,
      anchor: "top-right",
      z_index: 9,
    },

    promo_badge: {
      enabled: !!promo_text,
      x: isPortrait ? 0.85 : 0.8,
      y: isPortrait ? 0.35 : 0.15,
      style: "circle",
      anchor: "center",
      z_index: 10,
    },

    background_elements: [],
    text_behind_product: [],
    composition_notes: "Headline overlaps product creating visual tension and modern feel",
  };
}

/**
 * Get a sensible default layout based on format
 */
function getDefaultLayout(canvas, creativeDirection, promo_text) {
  const isPortrait = canvas.height > canvas.width;
  const isLandscape = canvas.width > canvas.height;

  // Select layout based on creative direction
  const designApproach = creativeDirection?.design_approach || "dynamic";
  const energyLevel = creativeDirection?.energy_level || "moderate";

  // Use balanced layout for minimal or feature-focused designs
  if (designApproach === "minimal" || designApproach === "feature-focused") {
    return getBalancedLayout(canvas, creativeDirection, promo_text);
  }

  // Use integrated/overlapping layout for bold/energetic designs
  if (designApproach === "bold" || energyLevel === "energetic") {
    return getOverlappingLayout(canvas, creativeDirection, promo_text);
  }

  // Dynamic layout with improved positioning (less lopsided)
  const layout = {
    layout_name: "Dynamic Product Focus",
    layout_reasoning: "Balanced asymmetric layout with visual weight distribution",

    product: {
      x: isLandscape ? 0.6 : 0.5,  // Changed: was 0.7/0.55, now more centered
      y: isPortrait ? 0.45 : 0.5,
      scale: isPortrait ? 0.45 : 0.5,
      anchor: "center",
      rotation: 0,
      z_index: 5,
    },

    headline: {
      x: isLandscape ? 0.08 : 0.5,  // Left for landscape, center for portrait/square
      y: isPortrait ? 0.08 : 0.15,
      max_width: isLandscape ? 0.45 : 0.8,
      anchor: isLandscape ? "top-left" : "top-center",
      integration: "separate",
      z_index: 6,
    },

    subhead: {
      x: isLandscape ? 0.08 : 0.5,
      y: isPortrait ? 0.78 : 0.72,
      max_width: isLandscape ? 0.4 : 0.7,
      anchor: isLandscape ? "top-left" : "top-center",
      z_index: 7,
    },

    cta: {
      x: isLandscape ? 0.08 : 0.5,
      y: isPortrait ? 0.9 : 0.85,
      style: "button",
      anchor: isLandscape ? "bottom-left" : "bottom-center",
      z_index: 8,
    },

    logo: {
      x: 0.92,
      y: 0.08,
      scale: 0.1,
      anchor: "top-right",
      z_index: 9,
    },

    promo_badge: {
      enabled: !!promo_text,
      x: 0.15,
      y: isPortrait ? 0.35 : 0.3,
      style: "circle",
      anchor: "center",
      z_index: 10,
    },

    // Conditional elements based on design approach
    background_elements: creativeDirection?.skip_elements === true ? [] : [
      {
        type: "contextual",
        depth: "far",
        x: 0.1,
        y: 0.3,
        scale: 0.25,
        blur: 8,
        opacity: 0.5,
        bleeds_edge: true,
        z_index: 1,
      },
      {
        type: "contextual",
        depth: "near",
        x: 0.85,
        y: 0.2,
        scale: 0.15,
        blur: 3,
        opacity: 0.7,
        bleeds_edge: false,
        z_index: 3,
      },
    ],

    text_behind_product: [],
    composition_notes: "Dynamic layout with balanced visual weight",
  };

  // Adjust for typography-first approach
  if (creativeDirection?.hero_strategy === "typography-first") {
    layout.headline.x = 0.5;
    layout.headline.y = 0.4;
    layout.headline.max_width = 0.8;
    layout.headline.anchor = "center";
    layout.product.scale = 0.3;
    layout.product.y = 0.75;
  }

  return layout;
}
