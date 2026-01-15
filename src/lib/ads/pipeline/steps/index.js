/**
 * V4 Pipeline Steps
 *
 * Each step is a discrete unit of the ad generation process.
 * Steps receive context and return additions to that context.
 */

// Phase 2: Core Pipeline
export { analyzeRequest } from "./analyze";
export { generateCreativeDirection } from "./creativeDirection";
export { designLayout } from "./layoutDesign";
export { generateCopy } from "./copyGeneration";
export { handleHero } from "./heroHandling";

// Phase 3: Visual Generation
export { generateBackground, generateBackgroundOptions } from "./backgroundGeneration";
export { generateElements, generateSingleElement } from "./elementsGeneration";
export { runQualityCheck, CHECKPOINTS, aggregateQualityScores } from "./qualityCheck";
export { compositeAd, saveComposite } from "./composite";

// Phase 4: Typography System
export { renderTypographyStep, compositeTypography, generateSpecialEffect } from "./typography";

// Phase 5: Color Grading & Cohesion
export { applyColorGradeStep, getColorGradeMetrics } from "./colorGrade";
