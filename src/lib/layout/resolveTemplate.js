/**
 * Wireframe template resolution helpers.
 * Loads adWireframes.json and provides utilities for template lookup and safe area resolution.
 */

import wireframesConfig from "@/data/adWireframes.json";

/**
 * Get all templates filtered by aspect ratio.
 * @param {string} aspectRatio - "1:1", "4:5", or "9:16"
 * @returns {Array} Templates for the given aspect ratio
 */
export function getTemplatesByAspect(aspectRatio) {
  return (wireframesConfig?.templates || []).filter((t) => t.aspectRatio === aspectRatio);
}

/**
 * Get a single template by id.
 * @param {string} id - e.g. "sq_topText_bottomImage", "p45_fullImage_overlay_topCenter"
 * @returns {Object|null} Template or null
 */
export function getTemplateById(id) {
  return (wireframesConfig?.templates || []).find((t) => t.id === id) ?? null;
}

/**
 * Check if a template is an overlay template (full-bleed image with text overlay/pane).
 * @param {Object} t - Template object
 * @returns {boolean}
 */
export function isOverlayTemplate(t) {
  return !!t?.isOverlayTemplate;
}

/**
 * Resolve safe area margins for a template.
 * Looks up safeAreaProfile from globalDefaults.safeArea.profiles and returns margins.
 * Returns null when safeArea is disabled for the template.
 * @param {Object} t - Template object
 * @returns {{ top: number, right: number, bottom: number, left: number }|null}
 */
export function getSafeAreaMargins(t) {
  if (!t) return null;
  if (t.safeArea?.enabled === false) return null;
  const profileName = t.safeAreaProfile;
  if (!profileName) return null;
  const profile = wireframesConfig?.globalDefaults?.safeArea?.profiles?.[profileName];
  return profile ?? null;
}
