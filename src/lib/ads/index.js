/**
 * Ad Generation V3 System
 * Typography-focused ads with programmatic gradients
 */

// Typography system
export {
  FONT_LIBRARY,
  FONT_PAIRINGS,
  TYPOGRAPHY_TEMPLATES,
  TYPOGRAPHY_TEMPLATE_OPTIONS,
  PERSONALITY_TO_TYPOGRAPHY,
  getTypographyForBrand,
  calculateTypographySizes,
  getTextColors,
  formatHeadlineWithBreaks,
} from "./typography.js";

// Gradient system
export {
  GRADIENT_TYPES,
  GRADIENT_TYPE_OPTIONS,
  generateGradient,
  getGradientForLayout,
  createCanvasGradient,
  drawGradientBackground,
  toCssGradient,
  getLuminance,
  darken,
  lighten,
  blend,
} from "./gradients.js";

// Layout system
export {
  AD_FORMATS,
  SPACING,
  LAYOUT_TEMPLATES,
  LAYOUT_OPTIONS,
  FORMAT_OPTIONS,
  getLayout,
  getFormatDimensions,
  calculatePositions,
  recommendLayout,
  calculateTextWidth,
} from "./layouts.js";

// Image request schema (canonical payload for image models)
export {
  imageRequestSchema,
  imageRequestBrandSchema,
  brandToImageRequestBrand,
  validateImageRequest,
  safeParseImageRequest,
} from "./imageRequestSchema";
