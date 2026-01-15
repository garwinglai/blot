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
    "integration": "separate" | "overlaps_product" | "behind_product",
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

  "text_behind_product": [],

  "composition_notes": "specific notes for the compositor"
}

Be CREATIVE with positioning. Don't default to centered everything.
Consider the format: square allows more centered layouts, portrait needs vertical flow, landscape needs horizontal balance.`;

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
 */
function validateElementSpec(spec, elementName, defaults) {
  if (!spec) return defaults;

  return {
    ...defaults,
    ...spec,
    x: clampValue(spec.x ?? defaults.x, -0.2, 1.2, `${elementName}.x`),
    y: clampValue(spec.y ?? defaults.y, -0.2, 1.2, `${elementName}.y`),
    scale: spec.scale !== undefined
      ? clampValue(spec.scale, 0.05, 1.5, `${elementName}.scale`)
      : defaults.scale,
    anchor: validateAnchor(spec.anchor, defaults.anchor),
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
  // Preserve integration field
  if (layout.headline && !layout.headline.integration) {
    layout.headline.integration = "separate";
  }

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
    // Validate each background element
    layout.background_elements = layout.background_elements.map((elem, i) =>
      validateElementSpec(elem, `background_element[${i}]`, {
        x: 0.5, y: 0.5, scale: 0.2, z_index: 1, blur: 0, opacity: 1,
      })
    );
  }

  if (!layout.text_behind_product) {
    layout.text_behind_product = [];
  }

  return layout;
}

/**
 * Get a sensible default layout based on format
 */
function getDefaultLayout(canvas, creativeDirection, promo_text) {
  const isPortrait = canvas.height > canvas.width;
  const isLandscape = canvas.width > canvas.height;

  // Base layout - product right, text left
  const layout = {
    layout_name: "Classic Product Focus",
    layout_reasoning: "Clean, professional layout with clear hierarchy",

    product: {
      x: isLandscape ? 0.7 : 0.55,
      y: isPortrait ? 0.45 : 0.5,
      scale: isPortrait ? 0.45 : 0.5,
      anchor: "center",
      rotation: 0,
      z_index: 5,
    },

    headline: {
      x: 0.08,
      y: isPortrait ? 0.12 : 0.2,
      max_width: isLandscape ? 0.4 : 0.5,
      anchor: "top-left",
      integration: "separate",
      z_index: 6,
    },

    subhead: {
      x: 0.08,
      y: isPortrait ? 0.75 : 0.65,
      max_width: 0.4,
      anchor: "top-left",
      z_index: 7,
    },

    cta: {
      x: 0.08,
      y: isPortrait ? 0.88 : 0.82,
      style: "button",
      anchor: "bottom-left",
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

    background_elements: [
      {
        type: "shape",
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
        type: "particle",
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
    composition_notes: "Standard layout with product focus",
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
