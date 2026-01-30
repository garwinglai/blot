/**
 * Quality Checkpoint System
 *
 * Claude Vision reviews at critical points to catch issues early.
 * Each checkpoint has specific criteria to evaluate.
 *
 * Checkpoints:
 * - PRE_COMPOSITE: Check background and elements before assembly
 * - POST_COMPOSITE: Check assembled image for cohesion
 * - TYPOGRAPHY: Check text integration and hierarchy
 * - FINAL: Overall quality and "would this pass as human-designed?"
 */

import { ChatAnthropic } from "@langchain/anthropic";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { invokeWithTimeout } from "../utils/claudeTimeout";
import { parseJsonFromResponse } from "../utils/jsonParser";

/**
 * Quality checkpoint types
 */
export const CHECKPOINTS = {
  PRE_COMPOSITE: "pre_composite",
  POST_COMPOSITE: "post_composite",
  TYPOGRAPHY: "typography",
  FINAL: "final",
};

/**
 * Checkpoint-specific prompts and criteria
 */
const CHECKPOINT_CONFIGS = {
  [CHECKPOINTS.PRE_COMPOSITE]: {
    name: "Pre-Composite Review",
    prompt: `Review these ad components BEFORE compositing.

## Background Image:
{background_description}

## Elements:
{elements_description}

## Brand Context:
- Energy: {brand_energy}
- Density: {density}
- Lighting Direction: {lighting_direction}

## Evaluate:
1. Does the background match the brand energy (minimal/moderate/rich)?
2. Does the background have subtle texture/life (not a flat gradient)?
3. Do elements relate to the product category?
4. Do elements have consistent lighting direction?
5. Is the color palette cohesive with brand colors?

## Output JSON:
{
  "background_score": 0-100,
  "elements_score": 0-100,
  "cohesion_score": 0-100,
  "issues": ["list of specific problems"],
  "suggestions": ["list of improvements"],
  "pass": boolean (true if all scores >= 70)
}`,
  },

  [CHECKPOINTS.POST_COMPOSITE]: {
    name: "Post-Composite Review",
    prompt: `Review this composited ad image for visual cohesion.

## CRITICAL VISUAL CRITERIA - Score each 0-100:

### 1. Lighting Consistency ({lighting_direction} light source)
CRITICAL: The light source is positioned at {lighting_direction}. ALL visual cues must be consistent:
- Shadows: Must cast AWAY from {lighting_direction}
- Highlights: Must appear on the side TOWARD {lighting_direction}
- Specular reflections: Must follow {lighting_direction} angle
- Ambient occlusion: Must be deeper on far side from light

Specific checks:
- Do ALL shadows point in consistent direction (away from {lighting_direction})?
- Are shadow opacities similar across elements (same light intensity)?
- Do product highlights appear on the {lighting_direction} side?
- Are there any impossible shadow directions?

Score 0-30: Major lighting inconsistencies (shadows going different directions)
Score 30-60: Minor inconsistencies (some elements lit from wrong side)
Score 60-80: Mostly consistent (small variations)
Score 80-100: Perfect lighting harmony (single light source feel)

### 2. Edge Quality
- Are element edges clean (no halos or hard cutouts)?
- No visible selection artifacts or white fringe?
- Edges blend naturally into scene?
Score 0-30: Obvious cutout appearance
Score 30-60: Some hard edges visible
Score 60-80: Mostly smooth
Score 80-100: Seamless integration

### 3. Color Unity
- Does everything look like same lighting/camera?
- No obviously different color temperatures?
- Warm elements on warm background, or cool on cool?
Score 0-30: Clearly different color temperatures
Score 30-60: Minor temperature mismatches
Score 60-80: Generally unified
Score 80-100: Perfect color harmony

### 4. Depth Believability
- Does blur create convincing 3D space?
- Far elements softer than near elements?
- Product is sharpest element in scene?
Score 0-30: Flat, no depth
Score 30-60: Unconvincing depth
Score 60-80: Believable depth
Score 80-100: Compelling 3D space

### 5. Product Prominence
- Is product clearly the visual hero?
- Scale appropriate (not too small, not overwhelming)?
- Position draws the eye?
Score 0-30: Product lost in scene
Score 30-60: Product present but not prominent
Score 60-80: Product is clear focus
Score 80-100: Product commands attention

## Brand Context:
- Energy: {brand_energy}
- Design Approach: {design_approach}

## Output JSON:
{
  "lighting_consistency_score": 0-100,
  "edge_quality_score": 0-100,
  "color_unity_score": 0-100,
  "depth_believability_score": 0-100,
  "product_prominence_score": 0-100,
  "overall_score": 0-100 (average of above),
  "lighting_issues": ["specific lighting/shadow problems found"],
  "issues": ["other visual problems found"],
  "suggestions": ["concrete improvements"],
  "pass": boolean (true if overall_score >= 70 AND lighting_consistency_score >= 60)
}`,
  },

  [CHECKPOINTS.TYPOGRAPHY]: {
    name: "Typography Review",
    prompt: `Review the typography integration in this ad.

## What to evaluate:
1. Is text hierarchy IMMEDIATELY clear? (hero word obvious)
2. Does text-behind-product integration look natural?
3. Do font choices match brand energy ({brand_energy})?
4. Is letter-spacing and line-height tightened (not default)?
5. Are at least 3 typography techniques visible?
6. Is text legible against background?
7. Does text feel DESIGNED, not typed?

## Copy Used:
Headline: {headline}
Subhead: {subhead}
CTA: {cta}

## CRITICAL: Copy-Typography Alignment Check
The copy tone and typography treatment MUST match:
- Professional/formal copy → clean serif or sophisticated sans-serif, minimal effects
- Playful/casual copy → rounded fonts, creative effects, color variation
- Bold/energetic copy → heavy weights, dynamic layouts, strong contrast
- Luxury/elegant copy → thin weights, generous spacing, subtle elegance

Copy Tone: {copy_tone}
Typography Treatment: {typography_treatment}

Does the typography style appropriately express the copy's tone?
- ALIGNED: Typography reinforces the message tone
- MISALIGNED: Typography contradicts or undermines the message

## Output JSON:
{
  "hierarchy_score": 0-100,
  "integration_score": 0-100,
  "brand_match_score": 0-100,
  "craftsmanship_score": 0-100,
  "legibility_score": 0-100,
  "copy_typography_alignment_score": 0-100,
  "overall_score": 0-100,
  "techniques_detected": ["list of typography techniques seen"],
  "alignment_analysis": "brief explanation of whether copy tone matches typography treatment",
  "issues": ["specific problems"],
  "suggestions": ["improvements"],
  "pass": boolean (true if overall_score >= 70 AND copy_typography_alignment_score >= 60)
}`,
  },

  [CHECKPOINTS.FINAL]: {
    name: "Final Review",
    prompt: `Final quality review - would a client pay for this?

## THE CRITICAL TEST:
You are a creative director deciding whether to send this to a client.
Be honest - would you stake your reputation on this ad?

## EVALUATION CRITERIA - Score each 0-100:

### 1. Human-Designed Appearance
- Could this pass as made by an agency?
- No "AI art" uncanny valley feeling?
- Professional polish throughout?
Score 0-30: Obviously AI-generated
Score 30-60: Some AI tells visible
Score 60-80: Passes casual inspection
Score 80-100: Indistinguishable from human work

### 2. AI Artifact Check (Look carefully for):
- Impossible physics (shadows going wrong way)
- Text distortion or garbled characters
- Extra fingers/limbs on any people
- Melting/morphing object edges
- Unrealistic reflections
- Pattern repetition artifacts
- "Dreamy" unfocused areas that should be sharp
List any found, or empty array if none.

### 3. Color Grading Cohesion
- Does final color grade unify all elements?
- Film grain (if present) feels natural?
- Vignette subtle, not heavy-handed?
- Consistent mood across entire image?
Score 0-30: Elements look separate
Score 30-60: Some color mismatches
Score 60-80: Generally unified
Score 80-100: Perfect visual harmony

### 4. Text Integration
- Typography feels part of the design?
- Text legible and well-positioned?
- Hierarchy immediately clear?
Score 0-30: Text looks pasted on
Score 30-60: Text present but not integrated
Score 60-80: Text works with design
Score 80-100: Text is design highlight

### 5. Brand Alignment
- Matches {brand_energy} energy level?
- Supports {ad_goal} goal effectively?
- Would {brand_name} approve this?
Score 0-30: Wrong brand feel
Score 30-60: Acceptable but generic
Score 60-80: On-brand
Score 80-100: Perfectly captures brand essence

### 5b. Brand Color Usage (IMPORTANT)
Brand Primary Color: {brand_primary_color}
Brand Accent Color: {brand_accent_color}

Check that brand colors appear meaningfully in the ad:
- Is the primary color visible in background, text, or key elements?
- Does the accent color appear in CTA, highlights, or supporting elements?
- Do the colors feel intentionally incorporated, not just present by accident?
- Is there enough brand color presence without being overwhelming?

Score 0-30: Brand colors absent or barely visible
Score 30-60: Some brand color present but not prominent
Score 60-80: Brand colors clearly present and purposeful
Score 80-100: Perfect brand color integration (instantly recognizable as this brand)

### 6. Client-Ready Assessment
- Would you present this without apology?
- Any embarrassing elements?
- Ready to run as-is?
Score 0-30: Would not present
Score 30-60: Would present with caveats
Score 60-80: Confident to present
Score 80-100: Proud to present

## Brand Context:
- Name: {brand_name}
- Energy: {brand_energy}
- Goal: {ad_goal}

## Output JSON:
{
  "human_designed_score": 0-100,
  "ai_artifacts_detected": boolean,
  "artifact_descriptions": ["list any AI tells found"],
  "color_grading_score": 0-100,
  "text_integration_score": 0-100,
  "brand_alignment_score": 0-100,
  "brand_color_usage_score": 0-100,
  "client_ready_score": 0-100,
  "overall_score": 0-100 (average of applicable scores),
  "brand_color_analysis": "brief analysis of how well brand colors are used",
  "final_issues": ["remaining problems to fix"],
  "final_verdict": "ready" | "needs_revision" | "major_issues",
  "pass": boolean (true if overall_score >= 75 AND no major AI artifacts AND brand_color_usage_score >= 50)
}`,
  },
};

/**
 * QC-1: Cached vision model instance for quality checks
 * Reusing the same model across multiple checkpoints improves efficiency
 */
let cachedVisionModel = null;

/**
 * Create or return cached vision model for quality checks
 * QC-1: Model is now cached to avoid re-creation overhead on each checkpoint
 */
function createVisionModel() {
  if (!cachedVisionModel) {
    cachedVisionModel = new ChatAnthropic({
      modelName: "claude-sonnet-4-20250514",
      temperature: 0.2, // Low temp for consistent evaluation
      maxTokens: 2048,
      anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    });
    console.log("[Quality] Created vision model instance (will be reused)");
  }
  return cachedVisionModel;
}

/**
 * Clear the cached model (useful for testing or resetting state)
 */
export function clearCachedVisionModel() {
  cachedVisionModel = null;
}

/**
 * Run a quality checkpoint
 * @param {string} checkpoint - Checkpoint type from CHECKPOINTS
 * @param {Object} context - Pipeline context
 * @param {string[]} imageUrls - Images to evaluate
 * @returns {Promise<Object>} Quality scores and feedback
 */
export async function runQualityCheck(checkpoint, context, imageUrls = []) {
  const config = CHECKPOINT_CONFIGS[checkpoint];

  if (!config) {
    throw new Error(`Unknown checkpoint: ${checkpoint}`);
  }

  console.log(`[Quality] Running ${config.name}...`);

  const { creativeDirection, brandKit, analysis, copy, layout } = context;

  // Build prompt with context
  let prompt = config.prompt
    .replace("{brand_energy}", creativeDirection?.energy_level || "moderate")
    .replace("{density}", brandKit?.visual_profile?.density || "moderate")
    .replace(/{lighting_direction}/g, creativeDirection?.lighting_direction || "top-left")
    .replace("{design_approach}", creativeDirection?.design_approach || "dynamic")
    .replace("{brand_name}", analysis?.brand_summary?.name || "Brand")
    .replace("{ad_goal}", context.ad_goal || "awareness")
    .replace("{headline}", copy?.headline?.full_text || "")
    .replace("{subhead}", copy?.subhead?.full_text || "")
    .replace("{cta}", copy?.cta?.text || "")
    // HIGH-5: Fix variable references - use copy.emotion (exists) not copy.tone (doesn't exist)
    // And use typography_direction directly, not copy_direction which doesn't exist
    .replace("{copy_tone}", copy?.emotion || creativeDirection?.typography_direction?.headline_energy || "professional")
    .replace("{typography_treatment}", context.typographyDecisions?.decisions?.overall_style || creativeDirection?.typography_direction?.font_mood || "clean modern")
    .replace("{brand_primary_color}", brandKit?.visual_profile?.primary_color || brandKit?.primary_color || "not specified")
    .replace("{brand_accent_color}", brandKit?.visual_profile?.accent_color || brandKit?.accent_color || "not specified");

  // Add descriptions for pre-composite
  if (checkpoint === CHECKPOINTS.PRE_COMPOSITE) {
    prompt = prompt
      .replace("{background_description}", context.background?.prompt || "Generated background")
      .replace("{elements_description}", JSON.stringify(context.elements?.map((e) => e.type) || []));
  }

  // Context-aware prompt adjustments - skip irrelevant criteria
  const hasProductHero = context.hero?.type !== "typography" && context.hero?.image_url;

  if (checkpoint === CHECKPOINTS.POST_COMPOSITE && !hasProductHero) {
    // Replace "Product Prominence" with "Visual Focal Point" when no product
    prompt = prompt.replace(
      /### 5\. Product Prominence[\s\S]*?Score 80-100: Product commands attention/,
      `### 5. Visual Focal Point
- Does the ad have a clear focal point?
- Is there an obvious visual hierarchy?
- Does the design draw the eye effectively?
Score 0-30: No clear focal point
Score 30-60: Focal point unclear
Score 60-80: Good visual hierarchy
Score 80-100: Compelling focal point`
    );
    // Update the output JSON field name
    prompt = prompt.replace(/"product_prominence_score":/g, '"visual_focal_score":');
  }

  if (checkpoint === CHECKPOINTS.TYPOGRAPHY && !hasProductHero) {
    // Remove "text-behind-product" reference since there's no product
    prompt = prompt.replace(
      /2\. Does text-behind-product integration look natural\?/,
      "2. Is text well-integrated with the background?"
    );
  }

  try {
    const model = createVisionModel();

    // Build message content
    const content = [
      { type: "text", text: prompt },
    ];

    // Add images if provided
    for (const url of imageUrls) {
      if (url) {
        content.push({
          type: "image_url",
          image_url: { url },
        });
      }
    }

    const response = await invokeWithTimeout(
      model,
      [
        new SystemMessage("You are a senior creative director reviewing ad quality. Be critical but constructive. Output ONLY valid JSON."),
        new HumanMessage({ content }),
      ],
      {
        timeout: 60000,
        operation: `Quality check ${checkpoint}`,
      }
    );

    // Use robust JSON parser that handles nested objects correctly
    let scores = parseJsonFromResponse(response.content, `Quality check ${checkpoint}`);

    // Normalize response to ensure overall_score and pass exist
    scores = normalizeQualityResponse(scores, checkpoint);

    // Improved logging with consistent format
    const passStatus = scores.pass ? "PASSED" : "FAILED";
    console.log(`[Quality] ${config.name}: ${passStatus} (score: ${scores.overall_score})`);

    if (scores.issues?.length > 0) {
      const issuePreview = scores.issues.slice(0, 3).join("; ");
      console.log(`[Quality] Issues (${scores.issues.length}): ${issuePreview}${scores.issues.length > 3 ? "..." : ""}`);
    }

    return {
      checkpoint,
      name: config.name,
      ...scores,
    };
  } catch (error) {
    console.error(`[Quality] ${config.name} failed:`, error.message);

    // Determine if this is an API/network error vs quality failure
    const isApiError = error.message.includes("timed out") ||
      error.message.includes("network") ||
      error.message.includes("ECONNREFUSED") ||
      error.message.includes("rate limit") ||
      error.message.includes("API");

    // Return failing result on error - don't hide problems
    // Pipeline can decide whether to continue based on this
    return {
      checkpoint,
      name: config.name,
      overall_score: 0,
      pass: false,
      skipped: true,
      apiError: isApiError,
      error: error.message,
      issues: [`Quality check failed: ${error.message}`],
      suggestions: isApiError
        ? ["Check API credentials and rate limits", "Verify network connectivity"]
        : ["Check API credentials and rate limits", "Verify image format"],
    };
  }
}

/**
 * Normalize quality check response to ensure required fields exist
 * Calculates overall_score from component scores if missing
 *
 * @param {Object} scores - Raw scores from Claude response
 * @param {string} checkpoint - Which checkpoint this is for
 * @returns {Object} Normalized scores with guaranteed overall_score and pass fields
 */
function normalizeQualityResponse(scores, checkpoint) {
  // Ensure overall_score exists and is valid
  if (typeof scores.overall_score !== "number" || isNaN(scores.overall_score)) {
    // Map checkpoints to their component score fields
    const componentFields = {
      [CHECKPOINTS.PRE_COMPOSITE]: ["background_score", "elements_score", "cohesion_score"],
      [CHECKPOINTS.POST_COMPOSITE]: ["lighting_consistency_score", "edge_quality_score", "color_unity_score", "depth_believability_score", "product_prominence_score"],
      [CHECKPOINTS.TYPOGRAPHY]: ["hierarchy_score", "integration_score", "brand_match_score", "craftsmanship_score", "legibility_score", "copy_typography_alignment_score"],
      [CHECKPOINTS.FINAL]: ["human_designed_score", "color_grading_score", "text_integration_score", "brand_alignment_score", "brand_color_usage_score", "client_ready_score"],
    };

    const fields = componentFields[checkpoint] || [];
    const validScores = fields
      .map(f => scores[f])
      .filter(s => typeof s === "number" && !isNaN(s));

    if (validScores.length > 0) {
      scores.overall_score = Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length);
      console.log(`[Quality] Calculated overall_score from ${validScores.length} components: ${scores.overall_score}`);
    } else {
      scores.overall_score = 0;
      console.warn(`[Quality] No valid component scores found, setting overall_score to 0`);
    }
  }

  // Ensure pass is boolean based on threshold
  if (typeof scores.pass !== "boolean") {
    scores.pass = scores.overall_score >= 70;
  }

  // Ensure issues and suggestions are arrays
  scores.issues = Array.isArray(scores.issues) ? scores.issues : [];
  scores.suggestions = Array.isArray(scores.suggestions) ? scores.suggestions : [];

  return scores;
}

/**
 * Aggregate quality scores across checkpoints
 * @param {Object[]} checkpointResults - Results from multiple checkpoints
 * @returns {Object} Aggregated quality data
 */
export function aggregateQualityScores(checkpointResults) {
  if (!checkpointResults || checkpointResults.length === 0) {
    return { overall: 0, passed: false };
  }

  const scores = checkpointResults
    .filter((r) => typeof r.overall_score === "number")
    .map((r) => r.overall_score);

  const average = scores.length > 0
    ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
    : 0;

  const allPassed = checkpointResults.every((r) => r.pass !== false);

  const allIssues = checkpointResults
    .flatMap((r) => r.issues || [])
    .filter(Boolean);

  const allSuggestions = checkpointResults
    .flatMap((r) => r.suggestions || [])
    .filter(Boolean);

  return {
    overall: average,
    passed: allPassed && average >= 70,
    checkpoints: checkpointResults.map((r) => ({
      name: r.name,
      score: r.overall_score,
      passed: r.pass,
    })),
    issues: [...new Set(allIssues)],
    suggestions: [...new Set(allSuggestions)],
  };
}
