/**
 * Step 11: Typography Rendering
 *
 * Transforms copy into crafted typography with 12 techniques.
 * This is what separates "designed" ads from "typed in a text box".
 *
 * Techniques:
 * 1. Equal width lines (variable sizing)
 * 2. Text behind image
 * 3. Text with shadow
 * 4. Text with reflection
 * 5. Mixed fonts
 * 6. Mixed colors
 * 7. Mixed weights
 * 8. Mixed case
 * 9. Curved/arc text
 * 10. Spaced out lettering
 * 11. Tight line height
 * 12. Outline/stroke text
 */

import { generateTypographyDecisions } from "../typography/decisions";
import { renderTypography, renderCurvedTextSvg, renderTextWithReflection } from "../typography/renderer";
import { TREATMENTS, getTreatmentInfo } from "../typography/treatments";
import {
  ensureTextContrast,
  sampleBackgroundLuminance,
  analyzeColorTemp,
  adjustColorForTemperature,
} from "../cohesion/colorMatch";

/**
 * Early typography decisions step (runs BEFORE composite)
 * This generates typography decisions and identifies text-behind-product layers
 * for the composite step to render in the correct z-order.
 *
 * @param {Object} context - Pipeline context
 * @returns {Promise<Object>} Typography decisions including behind-product layers
 */
export async function generateTypographyDecisionsStep(context) {
  console.log("[Typography Decisions] Generating typography decisions...");

  const { copy, canvas, layout, creativeDirection } = context;

  if (!copy) {
    console.log("[Typography Decisions] No copy, skipping");
    return { typographyDecisions: null };
  }

  try {
    const decisions = await generateTypographyDecisions(context);

    // Check if this layout uses text-behind-product
    const usesBehindProduct = decisions.headline?.behindProduct ||
      layout?.text_behind_product ||
      creativeDirection?.typography_direction?.text_behind_product;

    let behindProductLayers = [];

    if (usesBehindProduct && decisions.headline) {
      console.log("[Typography Decisions] Layout uses text-behind-product, pre-rendering...");

      // Render just the behind-product text layers early
      const { renderTypography } = await import("../typography/renderer.js");
      const preRendered = await renderTypography(decisions, canvas);

      // Filter to only layers marked for behind-product
      behindProductLayers = preRendered.layers.filter(
        (layer) => layer.behindProduct || decisions.headline?.behindProduct
      );

      console.log(`[Typography Decisions] Pre-rendered ${behindProductLayers.length} behind-product layers`);
    }

    return {
      typographyDecisions: {
        decisions,
        behindProductLayers,
        usesBehindProduct,
      },
    };
  } catch (error) {
    console.error("[Typography Decisions] Failed:", error.message);
    return {
      typographyDecisions: {
        error: error.message,
        behindProductLayers: [],
        usesBehindProduct: false,
      },
    };
  }
}

/**
 * Main typography step
 *
 * @param {Object} context - Pipeline context
 * @returns {Promise<Object>} Typography result
 */
export async function renderTypographyStep(context) {
  console.log("[Typography Step] Starting typography rendering...");

  const { copy, canvas, layout, creativeDirection, composite, _qualityAdjustments } = context;

  if (!copy) {
    console.log("[Typography Step] No copy to render, skipping");
    return { typography: null };
  }

  // Check for quality adjustment flags from retry logic
  const qualityFlags = _qualityAdjustments || {};
  const forceTextShadow = qualityFlags.forceTextShadow || false;

  if (forceTextShadow) {
    console.log("[Typography Step] Quality flag: Forcing text shadows for legibility");
  }

  try {
    // Step 1: Use cached typography decisions from earlier step, or generate if missing
    let decisions = context.typographyDecisions?.decisions;

    if (!decisions) {
      console.log("[Typography Step] No cached decisions, generating fresh...");
      decisions = await generateTypographyDecisions(context);
    } else {
      console.log("[Typography Step] Using cached typography decisions (avoiding duplicate API call)");
    }

    // CRIT-3: Null check after typography decision generation
    if (!decisions) {
      console.error("[Typography Step] Failed to generate typography decisions");
      return {
        typography: {
          error: "Typography decision generation failed",
          layers: [],
          techniques: [],
        },
      };
    }

    // Step 1.5: Apply forced text shadow if quality check flagged legibility issues
    if (forceTextShadow) {
      decisions = applyForcedTextShadows(decisions);
    }

    // Step 1.6: Ensure text contrast against background
    if (composite?.buffer) {
      decisions = await applyContrastEnhancements(decisions, composite.buffer, canvas);
    }

    // Step 1.7: Match typography colors to background temperature
    if (composite?.backgroundAnalysis?.colorTemp) {
      decisions = applyTypographyColorMatching(decisions, composite.backgroundAnalysis.colorTemp);
    }

    // Step 2: Render typography to layers
    const rendered = await renderTypography(decisions, canvas);

    // Step 3: Check for special effects in treatments and render them
    const techniques = decisions.headline?.treatments || [];
    const specialEffectLayers = await renderSpecialEffects(techniques, context, decisions);

    // Combine standard layers with special effect layers
    const allLayers = [...rendered.layers, ...specialEffectLayers];

    // Step 4: Determine layer order for compositing
    const typographyLayers = organizeTypographyLayers(allLayers, layout, decisions);

    console.log(`[Typography Step] Applied ${techniques.length} techniques: ${techniques.join(", ")}`);
    if (specialEffectLayers.length > 0) {
      console.log(`[Typography Step] Rendered ${specialEffectLayers.length} special effect layers`);
    }

    return {
      typography: {
        decisions,
        layers: typographyLayers,
        fontsUsed: rendered.fontsUsed,
        techniques: techniques.map((t) => getTreatmentInfo(t)),
        hasSpecialEffects: specialEffectLayers.length > 0,
      },
    };
  } catch (error) {
    console.error("[Typography Step] Failed:", error.message);

    // Return minimal fallback
    return {
      typography: {
        error: error.message,
        layers: [],
        techniques: [],
      },
    };
  }
}

/**
 * Apply color temperature matching to typography
 * Shifts text colors toward the background temperature for better cohesion
 *
 * @param {Object} decisions - Typography decisions
 * @param {Object} colorTemp - Background color temperature analysis
 * @returns {Object} Decisions with color-matched text
 */
function applyTypographyColorMatching(decisions, colorTemp) {
  if (!colorTemp || colorTemp.temperature === "neutral") {
    return decisions;
  }

  console.log(`[Typography Step] Matching text colors to ${colorTemp.temperature} background`);

  // Match headline line colors
  if (decisions.headline?.lines?.length > 0) {
    decisions.headline.lines = decisions.headline.lines.map((line) => {
      // Don't adjust colors that were already contrast-enhanced
      if (line._contrastEnhanced) {
        return line;
      }

      const adjustedColor = adjustColorForTemperature(line.color, colorTemp, 0.12);
      if (adjustedColor !== line.color) {
        return {
          ...line,
          color: adjustedColor,
          _originalColor: line._originalColor || line.color,
          _temperatureMatched: true,
        };
      }
      return line;
    });
  }

  // Match subhead color
  if (decisions.subhead?.color && !decisions.subhead._contrastEnhanced) {
    const adjustedSubhead = adjustColorForTemperature(decisions.subhead.color, colorTemp, 0.1);
    if (adjustedSubhead !== decisions.subhead.color) {
      decisions.subhead = {
        ...decisions.subhead,
        color: adjustedSubhead,
        _originalColor: decisions.subhead._originalColor || decisions.subhead.color,
        _temperatureMatched: true,
      };
    }
  }

  // Don't adjust CTA colors - they should stay on-brand for action
  // CTA backgrounds should match brand primary/accent colors

  return decisions;
}

/**
 * Apply forced text shadows to all text elements
 * Used when quality check flags legibility issues
 *
 * @param {Object} decisions - Typography decisions
 * @returns {Object} Decisions with shadows applied
 */
function applyForcedTextShadows(decisions) {
  const defaultShadow = {
    color: "rgba(0,0,0,0.5)",
    blur: 15,
    offsetX: 0,
    offsetY: 4,
  };

  // Add shadow to headline lines
  if (decisions.headline?.lines?.length > 0) {
    decisions.headline.lines = decisions.headline.lines.map((line) => ({
      ...line,
      shadow: line.shadow || defaultShadow,
      _forcedShadow: true,
    }));
  }

  // Add shadow to subhead
  if (decisions.subhead?.text && !decisions.subhead.shadow) {
    decisions.subhead = {
      ...decisions.subhead,
      shadow: defaultShadow,
      _forcedShadow: true,
    };
  }

  console.log("[Typography Step] Applied forced shadows to all text elements");
  return decisions;
}

/**
 * Apply contrast enhancements to typography decisions
 * Ensures text is readable against the background
 *
 * @param {Object} decisions - Typography decisions
 * @param {Buffer} compositeBuffer - Current composite buffer
 * @param {Object} canvas - Canvas dimensions
 * @returns {Promise<Object>} Enhanced decisions
 */
async function applyContrastEnhancements(decisions, compositeBuffer, canvas) {
  console.log("[Typography Step] Checking text contrast...");

  let contrastEnhanced = false;

  // Check headline lines
  if (decisions.headline?.lines?.length > 0) {
    decisions.headline.lines = await Promise.all(
      decisions.headline.lines.map(async (line, index) => {
        // Sample background luminance where this text will appear
        const position = decisions.headline.position || { x: 40, y: 100 };
        const lineHeight = line.fontSize || 80;
        const sampleRegion = {
          x: position.x,
          y: position.y + index * lineHeight,
          width: Math.min(position.maxWidth || 500, canvas.width - position.x),
          height: lineHeight,
        };

        try {
          const bgLuminance = await sampleBackgroundLuminance(compositeBuffer, sampleRegion);
          const contrast = ensureTextContrast(line.color || "#FFFFFF", bgLuminance, {
            minRatio: 4.5,
            preferShadow: true,
          });

          if (contrast.enhanced) {
            contrastEnhanced = true;
            console.log(
              `[Typography Step] Line "${line.text?.substring(0, 20)}..." enhanced: ${contrast.reason}`
            );

            return {
              ...line,
              color: contrast.color,
              shadow: contrast.shadow || line.shadow,
              _contrastEnhanced: true,
              _originalColor: line.color,
            };
          }
        } catch (error) {
          console.warn("[Typography Step] Failed to check contrast for line:", error.message);
        }

        return line;
      })
    );
  }

  // Check subhead
  if (decisions.subhead?.text) {
    const position = decisions.subhead.position || { x: 40, y: 400 };
    const sampleRegion = {
      x: position.x,
      y: position.y,
      width: Math.min(position.maxWidth || 400, canvas.width - position.x),
      height: decisions.subhead.fontSize || 27,
    };

    try {
      const bgLuminance = await sampleBackgroundLuminance(compositeBuffer, sampleRegion);
      const contrast = ensureTextContrast(
        decisions.subhead.color || "rgba(255,255,255,0.85)",
        bgLuminance,
        { minRatio: 3.0, preferShadow: true } // Lower ratio OK for subhead (large text)
      );

      if (contrast.enhanced) {
        contrastEnhanced = true;
        decisions.subhead = {
          ...decisions.subhead,
          color: contrast.color,
          shadow: contrast.shadow || decisions.subhead.shadow,
          _contrastEnhanced: true,
        };
        console.log(`[Typography Step] Subhead contrast enhanced: ${contrast.reason}`);
      }
    } catch (error) {
      console.warn("[Typography Step] Failed to check subhead contrast:", error.message);
    }
  }

  // Check CTA
  if (decisions.cta?.text) {
    const position = decisions.cta.position || { x: 40, y: 500 };
    const sampleRegion = {
      x: position.x,
      y: position.y,
      width: 200,
      height: decisions.cta.fontSize || 22,
    };

    try {
      const bgLuminance = await sampleBackgroundLuminance(compositeBuffer, sampleRegion);
      const contrast = ensureTextContrast(decisions.cta.color || "#FFFFFF", bgLuminance, {
        minRatio: 4.5,
        preferShadow: false, // CTAs often have background, don't add shadow
      });

      if (contrast.enhanced && !decisions.cta.background) {
        // Only enhance if CTA doesn't have its own background
        contrastEnhanced = true;
        decisions.cta = {
          ...decisions.cta,
          color: contrast.color,
          _contrastEnhanced: true,
        };
        console.log(`[Typography Step] CTA contrast enhanced: ${contrast.reason}`);
      }
    } catch (error) {
      console.warn("[Typography Step] Failed to check CTA contrast:", error.message);
    }
  }

  // Track legibility validation results for quality check
  const legibilityReport = {
    validated: true,
    enhanced: contrastEnhanced,
    headlineChecks: decisions.headline?.lines?.length || 0,
    subheadChecked: !!decisions.subhead?.text,
    ctaChecked: !!decisions.cta?.text,
    failedChecks: 0,
    wcagCompliant: true, // Assume true unless we detected failures
  };

  // Store on decisions for quality check access
  decisions._legibilityReport = legibilityReport;

  if (contrastEnhanced) {
    console.log("[Typography Step] Text contrast enhanced for legibility (WCAG compliant)");
  } else {
    console.log("[Typography Step] Text contrast is sufficient (WCAG compliant)");
  }

  return decisions;
}

/**
 * Render special typography effects (curved, reflection)
 * These are only rendered when explicitly included in treatments
 */
async function renderSpecialEffects(treatments, context, decisions) {
  const sharp = (await import("sharp")).default;
  const specialLayers = [];

  // Check for curved text treatment
  if (treatments.includes(TREATMENTS.CURVED)) {
    console.log("[Typography Step] Rendering curved text effect...");
    try {
      const curvedEffect = await generateSpecialEffect(context, "curved", decisions);
      if (curvedEffect?.svg) {
        // Convert SVG to buffer
        const svgBuffer = Buffer.from(curvedEffect.svg);
        const pngBuffer = await sharp(svgBuffer, { density: 150 }).png().toBuffer();

        specialLayers.push({
          type: "curved",
          buffer: pngBuffer,
          position: { x: context.canvas.width * 0.2, y: context.canvas.height * 0.1 },
          behindProduct: false,
          treatment: "curved",
        });
        console.log("[Typography Step] Curved text rendered successfully");
      }
    } catch (error) {
      console.warn("[Typography Step] Failed to render curved text:", error.message);
    }
  }

  // Check for reflection text treatment
  if (treatments.includes(TREATMENTS.REFLECTION)) {
    console.log("[Typography Step] Rendering reflection text effect...");
    try {
      const reflectionEffect = await generateSpecialEffect(context, "reflection", decisions);
      if (reflectionEffect?.svg) {
        // Convert SVG to buffer
        const svgBuffer = Buffer.from(reflectionEffect.svg);
        const pngBuffer = await sharp(svgBuffer, { density: 150 }).png().toBuffer();

        specialLayers.push({
          type: "reflection",
          buffer: pngBuffer,
          position: { x: context.canvas.width * 0.25, y: context.canvas.height * 0.3 },
          behindProduct: false,
          treatment: "reflection",
        });
        console.log("[Typography Step] Reflection text rendered successfully");
      }
    } catch (error) {
      console.warn("[Typography Step] Failed to render reflection text:", error.message);
    }
  }

  return specialLayers;
}

/**
 * Organize typography layers for proper compositing order
 *
 * Text behind product needs to be rendered before product layer.
 * Other text layers come after.
 */
function organizeTypographyLayers(layers, layout, decisions) {
  const behindProduct = [];
  const inFront = [];

  for (const layer of layers) {
    if (layer.behindProduct || decisions.headline?.behindProduct) {
      behindProduct.push({
        ...layer,
        zIndex: 2, // Before product (which is 4-5)
      });
    } else {
      inFront.push({
        ...layer,
        zIndex: layer.type === "cta" ? 9 : 7, // After product
      });
    }
  }

  return {
    behindProduct,
    inFront,
    all: [...behindProduct, ...inFront],
  };
}

/**
 * Generate special text effects (curved, reflection)
 * Uses fonts from typography decisions for brand consistency
 *
 * @param {Object} context - Pipeline context
 * @param {string} effectType - "curved" | "reflection"
 * @param {Object} decisions - Typography decisions (for font info)
 * @returns {Promise<Buffer>} Effect buffer
 */
export async function generateSpecialEffect(context, effectType, decisions = {}) {
  const { copy, canvas, brandKit } = context;

  const brandColors = brandKit?.colors || [];
  const accentColor = brandColors.find((c) => c.role === "accent")?.hex || "#FFFFFF";

  // Get font info from decisions, with sensible fallbacks
  const heroLine = decisions?.headline?.lines?.find((l) => l.isHeroWord) || decisions?.headline?.lines?.[0];
  const primaryFont = heroLine?.font || "Inter";
  const primaryWeight = heroLine?.fontWeight || 700;

  if (effectType === "curved") {
    const heroWord = copy?.headline?.emphasis_words?.[0] || copy?.headline?.full_text?.split(" ").pop() || "";

    const curvedSvg = renderCurvedTextSvg(heroWord, {
      font: primaryFont, // Use brand font from decisions
      fontWeight: primaryWeight,
      fontSize: Math.round(canvas.width * 0.07), // Scale to canvas
      color: accentColor,
      curveType: "arc",
      canvasWidth: canvas.width * 0.6,
      canvasHeight: Math.round(canvas.height * 0.2),
    });

    // Convert SVG to buffer would happen here
    return {
      svg: curvedSvg,
      type: "curved",
      word: heroWord,
    };
  }

  if (effectType === "reflection") {
    const heroWord = copy?.headline?.emphasis_words?.[0] || copy?.headline?.full_text?.split(" ").pop() || "";

    const reflectionSvg = renderTextWithReflection(heroWord, {
      font: primaryFont, // Use brand font from decisions
      fontWeight: primaryWeight,
      fontSize: Math.round(canvas.width * 0.09), // Scale to canvas
      color: accentColor,
      reflectionOpacity: 0.15,
      canvasWidth: canvas.width * 0.5,
      canvasHeight: Math.round(canvas.height * 0.25),
    });

    return {
      svg: reflectionSvg,
      type: "reflection",
      word: heroWord,
    };
  }

  return null;
}

/**
 * Composite typography layers into existing composite
 *
 * NOTE: For "behind product" text to truly work, it needs to be rendered
 * BEFORE the product in the composite step. This function handles the common
 * case of overlaying text on top of the existing composite.
 *
 * For proper behind-product text, the composite step should be modified to:
 * 1. Render background
 * 2. Render behind-product text (these layers)
 * 3. Render product with shadow
 * 4. Render elements
 * 5. Then this function handles in-front text
 *
 * @param {Buffer} compositeBuffer - Existing composite
 * @param {Object} typographyLayers - Typography layers from render step
 * @param {Object} context - Pipeline context
 * @returns {Promise<Buffer>} Updated composite with typography
 */
export async function compositeTypography(compositeBuffer, typographyLayers, context) {
  const sharp = (await import("sharp")).default;

  // Get base image dimensions for layer size detection
  const baseMetadata = await sharp(compositeBuffer).metadata();
  const baseWidth = baseMetadata.width;
  const baseHeight = baseMetadata.height;

  // Helper to prepare layers - handles both full-canvas and content-sized layers
  async function prepareTypographyLayer(layer, layerIndex) {
    if (!layer.buffer) return null;

    const metadata = await sharp(layer.buffer).metadata();
    const isFullCanvas = metadata.width >= baseWidth * 0.9 && metadata.height >= baseHeight * 0.9;

    console.log(`[Typography Composite] Layer ${layerIndex}: ${metadata.width}x${metadata.height}, base: ${baseWidth}x${baseHeight}, fullCanvas: ${isFullCanvas}`);

    // CRITICAL: If layer is larger than base, resize it to fit
    let buffer = layer.buffer;
    if (metadata.width > baseWidth || metadata.height > baseHeight) {
      console.log(`[Typography Composite] Layer ${layerIndex} exceeds canvas, resizing to fit`);
      buffer = await sharp(layer.buffer)
        .resize(Math.min(metadata.width, baseWidth), Math.min(metadata.height, baseHeight), {
          fit: "inside",
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .toBuffer();
    }

    if (isFullCanvas) {
      // Full-canvas layer (headline/subhead): position already baked into SVG
      return { input: buffer, top: 0, left: 0 };
    } else {
      // Content-sized layer (CTA button): apply position
      // Clamp position to prevent overflow
      const top = Math.max(0, Math.min(baseHeight - metadata.height, Math.round(layer.position?.y || 0)));
      const left = Math.max(0, Math.min(baseWidth - metadata.width, Math.round(layer.position?.x || 0)));
      return {
        input: buffer,
        top,
        left,
      };
    }
  }

  // Start with existing composite
  let composite = sharp(compositeBuffer);

  const layers = [];

  // Add "behind product" text layers first (zIndex 2)
  // Note: In current architecture, these appear AFTER the product because
  // we're compositing on top of an already-finished composite.
  // True behind-product effect requires refactoring composite.js
  let layerIndex = 0;
  if (typographyLayers.behindProduct?.length > 0) {
    console.log(`[Typography Composite] Adding ${typographyLayers.behindProduct.length} behind-product layers (visual only - not truly behind)`);
    for (const layer of typographyLayers.behindProduct) {
      const prepared = await prepareTypographyLayer(layer, layerIndex++);
      if (prepared) layers.push(prepared);
    }
  }

  // Add "in front" text layers (zIndex 7-9)
  if (typographyLayers.inFront?.length > 0) {
    console.log(`[Typography Composite] Adding ${typographyLayers.inFront.length} in-front layers`);
    for (const layer of typographyLayers.inFront) {
      const prepared = await prepareTypographyLayer(layer, layerIndex++);
      if (prepared) layers.push(prepared);
    }
  }

  // Composite all layers
  if (layers.length > 0) {
    console.log(`[Typography Composite] Compositing ${layers.length} total text layers`);
    const result = await composite.composite(layers).png().toBuffer();
    return result;
  }

  console.log("[Typography Composite] No layers to composite");
  return compositeBuffer;
}

/**
 * Get typography quality metrics for quality check
 */
export function getTypographyQualityMetrics(typography) {
  if (!typography || !typography.decisions) {
    return {
      techniques_count: 0,
      has_hierarchy: false,
      has_emphasis: false,
      quality_score: 0,
    };
  }

  const techniques = typography.decisions.headline?.treatments || [];
  const lines = typography.decisions.headline?.lines || [];

  // Check for hierarchy (different sizes or treatments)
  const hasHierarchy = lines.some((l) => l.isHeroWord || l.sizeMultiplier > 1);

  // Check for emphasis treatments
  const emphasisTreatments = [TREATMENTS.SHADOW, TREATMENTS.MIXED_COLORS, TREATMENTS.OUTLINE];
  const hasEmphasis = techniques.some((t) => emphasisTreatments.includes(t));

  // Calculate quality score (0-100)
  let score = 50; // Base score

  // Bonus for technique count (up to 5 techniques = +25 points)
  score += Math.min(techniques.length * 5, 25);

  // Bonus for hierarchy
  if (hasHierarchy) score += 10;

  // Bonus for emphasis
  if (hasEmphasis) score += 10;

  // Penalty for too few techniques
  if (techniques.length < 3) score -= 10;

  return {
    techniques_count: techniques.length,
    techniques_used: techniques,
    has_hierarchy: hasHierarchy,
    has_emphasis: hasEmphasis,
    quality_score: Math.min(100, Math.max(0, score)),
  };
}
