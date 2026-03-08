/**
 * Brand analysis: website scraping, visual profile, image classification
 */

export { analyzeBrandFromContent, extractLogoUrl } from "./brandAnalysis";
export { analyzeVisualProfile, computeAdGuidance } from "./visualProfileAnalysis";
export { classifyImages, hasProductImages, calculateResolutionScore, filterImagesBySize } from "./imageClassification";
export { extractColorHints, isNeutralColor } from "./colorAnalysis";
