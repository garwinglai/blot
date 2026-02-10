/**
 * Template Selector
 *
 * Picks the best layout template for a given angle + format + brand context.
 * Each angle maps to 2-4 compatible templates. The selector scores and picks
 * the best match, with randomization so batches get visual variety.
 */

import { LAYOUT_TEMPLATES, TEMPLATE_KEYS } from "./templates";
import { ANGLE_TYPES } from "../angles/angleTypes";

/**
 * Select the best template for a given context.
 *
 * @param {Object} options
 * @param {string} options.angle - Angle key (e.g., "benefit", "promo")
 * @param {string} options.format - Canvas format ("square" | "portrait" | "landscape" | "story")
 * @param {string|null} options.brandType - "product" | "saas" | "service" | etc.
 * @param {boolean} options.hasProductImages - Whether brand has product images
 * @param {string|null} options.conceptType - From creativeDirection (overrides angle default)
 * @param {string[]} options.excludeTemplates - Templates to avoid (for variety in batches)
 * @returns {{ templateKey: string, template: Object, reasoning: string }}
 */
export function selectTemplate({
  angle,
  format = "square",
  brandType = null,
  hasProductImages = true,
  conceptType = null,
  excludeTemplates = [],
} = {}) {
  const angleDef = ANGLE_TYPES[angle];

  // Score each template
  const scored = TEMPLATE_KEYS
    .filter((key) => !excludeTemplates.includes(key))
    .map((key) => {
      const template = LAYOUT_TEMPLATES[key];
      let score = 0;

      // ── Angle compatibility (biggest factor) ───────────────────────
      if (template.bestFor.includes(angle)) {
        score += 10;
      } else {
        // Check if angle's concept_type aligns with any compatible angle
        const conceptMatch = template.bestFor.some(
          (a) => ANGLE_TYPES[a]?.concept_type === (conceptType || angleDef?.concept_type)
        );
        if (conceptMatch) score += 5;
      }

      // ── Format compatibility ───────────────────────────────────────
      if (template.bestFormats.includes(format)) {
        score += 8;
      } else {
        score -= 3; // Penalty for format mismatch
      }

      // ── Brand type affinity ────────────────────────────────────────
      if (!hasProductImages) {
        // No product images — prefer text-forward layouts
        if (key === "minimal_typography" || key === "bold_stat_hero") {
          score += 4;
        }
        // Penalize product-dominant layouts
        if (key === "full_bleed_overlay" || key === "product_grid") {
          score -= 5;
        }
      }

      if (brandType === "saas" || brandType === "service") {
        // Services/SaaS benefit from typography-first
        if (key === "minimal_typography" || key === "testimonial_card") {
          score += 3;
        }
      }

      if (brandType === "ecommerce" || brandType === "product") {
        // Product brands benefit from product-forward layouts
        if (key === "hero_center_text_split" || key === "full_bleed_overlay") {
          score += 3;
        }
      }

      // ── Story format special handling ──────────────────────────────
      if (format === "story") {
        if (key === "story_vertical") score += 6;
        if (key === "landscape_hero") score -= 8;
      }
      if (format === "landscape") {
        if (key === "landscape_hero") score += 6;
        if (key === "story_vertical") score -= 8;
      }

      // ── Randomization for variety ──────────────────────────────────
      score += Math.random() * 3;

      return { key, template, score };
    });

  // Sort by score, take the best
  scored.sort((a, b) => b.score - a.score);
  const winner = scored[0];

  if (!winner) {
    // Fallback: hero_center_text_split is the safest default
    const fallbackKey = "hero_center_text_split";
    return {
      templateKey: fallbackKey,
      template: LAYOUT_TEMPLATES[fallbackKey],
      reasoning: "Fallback: no compatible templates found",
    };
  }

  return {
    templateKey: winner.key,
    template: winner.template,
    reasoning: `Selected "${winner.template.name}" (score: ${winner.score.toFixed(1)}) for ${angle} angle on ${format} format`,
  };
}

/**
 * Select unique templates for a batch of angles.
 * Ensures each angle gets a different template for visual variety.
 *
 * @param {string[]} angles - Array of angle keys
 * @param {string} format - Canvas format
 * @param {Object} brandContext - { brandType, hasProductImages }
 * @returns {Map<string, { templateKey: string, template: Object, reasoning: string }>}
 */
export function selectTemplatesForBatch(angles, format, brandContext = {}) {
  const results = new Map();
  const usedTemplates = [];

  for (const angle of angles) {
    const result = selectTemplate({
      angle,
      format,
      brandType: brandContext.brandType || null,
      hasProductImages: brandContext.hasProductImages ?? true,
      excludeTemplates: usedTemplates,
    });

    results.set(angle, result);
    usedTemplates.push(result.templateKey);
  }

  return results;
}
