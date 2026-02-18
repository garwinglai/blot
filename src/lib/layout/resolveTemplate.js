/**
 * Wireframe template resolution helpers.
 * Loads adWireframes.json and provides utilities for template lookup and safe area resolution.
 */

import wireframesConfig from "@/data/adWireframes.json";

/**
 * User-friendly display names for layout templates (id -> displayName).
 * IDs are kept for API/logic reference; displayName is shown in the UI.
 */
const LAYOUT_DISPLAY_NAMES = {
  auto_layout: "Auto",
  sq_topText_bottomImage: "Text Top, Image Bottom",
  sq_bottomText_topImage: "Text Bottom, Image Top",
  sq_rightText_leftImage: "Text Right, Image Left",
  sq_leftText_rightImage: "Text Left, Image Right",
  sq_fullImage_overlay_topCenter: "Full Image, Text Overlay Top",
  sq_fullImage_overlay_bottomCenter: "Full Image, Text Overlay Bottom",
  sq_fullImage_pane_left: "Full Image, Side Pane Left",
  sq_fullImage_pane_right: "Full Image, Side Pane Right",
  p45_topText_bottomImage: "Text Top, Image Bottom",
  p45_bottomText_topImage: "Text Bottom, Image Top",
  p45_rightText_leftImage: "Text Right, Image Left",
  p45_leftText_rightImage: "Text Left, Image Right",
  p45_fullImage_overlay_topCenter: "Full Image, Text Overlay Top",
  p45_fullImage_overlay_bottomCenter: "Full Image, Text Overlay Bottom",
  p45_fullImage_pane_left: "Full Image, Side Pane Left",
  p45_fullImage_pane_right: "Full Image, Side Pane Right",
  s916_topText_bottomImage: "Story: Text Top, Image Bottom",
  s916_bottomText_topImage: "Story: Text Bottom, Image Top",
  s916_rightText_leftImage: "Story: Text Right, Image Left",
  s916_leftText_rightImage: "Story: Text Left, Image Right",
  s916_fullImage_overlay_topCenter: "Story: Full Image, Text Overlay Top",
  s916_fullImage_overlay_bottomCenter: "Story: Full Image, Text Overlay Bottom",
  s916_fullImage_pane_left: "Story: Full Image, Side Pane Left",
  s916_fullImage_pane_right: "Story: Full Image, Side Pane Right",
  w169_topText_bottomImage: "Text Top, Image Bottom",
  w169_bottomText_topImage: "Text Bottom, Image Top",
  w169_leftText_rightImage: "Text Left, Image Right",
  w169_rightText_leftImage: "Text Right, Image Left",
  w169_fullImage_overlay_topCenter: "Full Image, Text Overlay Top",
  w169_fullImage_overlay_bottomCenter: "Full Image, Text Overlay Bottom",
  w169_fullImage_pane_left: "Full Image, Side Pane Left",
  w169_fullImage_pane_right: "Full Image, Side Pane Right",
};

/**
 * Get user-friendly display name for a layout template.
 * @param {Object|string} templateOrId - Template object or template id
 * @returns {string} Display name for UI
 */
export function getLayoutDisplayName(templateOrId) {
  if (!templateOrId) return "";
  const id = typeof templateOrId === "string" ? templateOrId : templateOrId?.id;
  if (LAYOUT_DISPLAY_NAMES[id]) return LAYOUT_DISPLAY_NAMES[id];
  const template = typeof templateOrId === "object" ? templateOrId : getTemplateById(id);
  return template?.name ?? id ?? "";
}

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
