/**
 * Fallback Strategy
 *
 * When quality checks fail, apply mechanical fixes to the spec and retry.
 * No LLM re-planning — just deterministic adjustments.
 */

import { bestTextColor } from "./contrast";
import { BG_CLASS } from "../backgrounds/index";
import { TEMPLATE_IDS, TEMPLATES } from "../templates/index";

/**
 * Apply fallback adjustments to a spec based on quality failures.
 *
 * Returns a modified spec, or null if no more fallbacks are possible.
 *
 * @param {Object} spec — current CreativeSpec
 * @param {{ check: string, detail: string, sampledBg?: string }[]} failures
 * @param {number} attempt — 0-indexed fallback attempt count
 * @returns {Object|null} modified spec, or null to give up
 */
export function applyFallback(spec, failures, attempt) {
  // Clone so we don't mutate the original
  const next = JSON.parse(JSON.stringify(spec));
  // Preserve non-serializable fields
  next.template = spec.template;
  next.productBuffer = spec.productBuffer;
  next.logoBuffer = spec.logoBuffer;

  let changed = false;
  const isLifestyle = next.bgClass === BG_CLASS.LIFESTYLE_CROP || next.productType === "full_scene";

  for (const failure of failures) {
    const { check, sampledBg } = failure;

    switch (check) {
      case "headline_contrast":
      case "subhead_contrast": {
        // Use the actual sampled background color if available (from quality check),
        // otherwise fall back to bgConfig colors
        const bgColor = sampledBg || next.bgConfig?.color || next.bgConfig?.color1 || "#1a1a2e";
        const safeColor = bestTextColor(bgColor);

        if (check === "headline_contrast" && next.copy?.headline) {
          next.copy.headline.color = safeColor;
          // For lifestyle backgrounds, also add text shadow for extra contrast
          if (isLifestyle) {
            next.copy.headline.shadow = true;
          }
          changed = true;
        }
        if (check === "subhead_contrast" && next.copy?.subhead) {
          next.copy.subhead.color = safeColor;
          if (isLifestyle) {
            next.copy.subhead.shadow = true;
          }
          changed = true;
        }

        // For lifestyle backgrounds on attempt >= 1, increase overlay opacity
        if (isLifestyle && attempt >= 1) {
          next._overlayOpacity = Math.min(0.85, 0.6 + attempt * 0.1);
          changed = true;
        }
        break;
      }

      case "product_size": {
        // Can't resize product beyond region bounds — skip
        break;
      }

      case "brand_color": {
        // Swap background to use brand primary color
        if (next.bgClass === BG_CLASS.GRADIENT) {
          const brandPrimary = spec.brandKit?.colors?.[0]?.hex;
          if (brandPrimary) {
            next.bgConfig.color1 = brandPrimary;
            changed = true;
          }
        } else if (next.bgClass === BG_CLASS.FLAT_COLOR) {
          const brandPrimary = spec.brandKit?.colors?.[0]?.hex;
          if (brandPrimary) {
            next.bgConfig.color = brandPrimary;
            changed = true;
          }
        }
        break;
      }

      case "canvas_bounds": {
        // Try a different template with more generous text regions
        if (attempt >= 1) {
          const current = next.templateId;
          const alt = TEMPLATE_IDS.find((id) => id !== current && TEMPLATES[id]);
          if (alt) {
            next.templateId = alt;
            next.template = TEMPLATES[alt];
            changed = true;
          }
        }
        break;
      }
    }
  }

  return changed ? next : null;
}
