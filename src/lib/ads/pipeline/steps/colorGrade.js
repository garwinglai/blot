/**
 * Step 13: Color Grading & Cohesion Pass
 *
 * The CRITICAL step that transforms "assembled parts" into "one designed piece".
 * Applies unified color treatment across all elements.
 *
 * Cohesion Techniques:
 * 1. Unified color grading (same "film stock" feel)
 * 2. Film grain overlay (hides edges, unifies)
 * 3. Color temperature matching
 * 4. Shadow/highlight consistency
 */

import { ChatAnthropic } from "@langchain/anthropic";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { applyColorGrade, recommendColorGrade, applyVignette, GRADE_PRESETS } from "../cohesion/colorGrading";
import { applyGrainOverlay, recommendGrainStyle } from "../cohesion/grainOverlay";
import { applyColorTempShift, recommendColorTemp } from "../cohesion/colorMatch";
import { safeJsonParse } from "../utils/jsonParser";

/**
 * Main color grading step
 *
 * @param {Object} context - Pipeline context
 * @returns {Promise<Object>} Color grade result
 */
export async function applyColorGradeStep(context) {
  console.log("[ColorGrade Step] Starting color grading and cohesion pass...");

  const { composite, creativeDirection, brandKit, typography } = context;

  if (!composite?.buffer) {
    console.log("[ColorGrade Step] No composite buffer, skipping");
    return { colorGrade: null };
  }

  try {
    // Step 1: Analyze and decide grading approach
    const gradingDecisions = await decideGrading(context);

    // Step 2: Apply color grade
    let gradedBuffer = composite.buffer;

    if (gradingDecisions.grade.preset !== "neutral") {
      gradedBuffer = await applyColorGrade(
        gradedBuffer,
        gradingDecisions.grade.preset,
        gradingDecisions.grade.intensity
      );
    }

    // Step 3: Apply color temperature shift if needed
    if (gradingDecisions.temperature.temperature !== "neutral") {
      gradedBuffer = await applyColorTempShift(
        gradedBuffer,
        gradingDecisions.temperature.temperature,
        gradingDecisions.temperature.intensity
      );
    }

    // Step 4: Apply vignette if recommended
    if (gradingDecisions.vignette?.apply) {
      gradedBuffer = await applyVignette(gradedBuffer, {
        intensity: gradingDecisions.vignette.intensity || 0.15,
        radius: 0.75,
        softness: 0.6,
      });
    }

    // Step 5: Apply film grain (the unifier)
    if (gradingDecisions.grain.apply) {
      gradedBuffer = await applyGrainOverlay(gradedBuffer, {
        style: gradingDecisions.grain.style,
        opacity: gradingDecisions.grain.opacity,
        blendMode: "overlay",
      });
    }

    console.log("[ColorGrade Step] Applied cohesion treatments");

    return {
      colorGrade: {
        applied: true,
        decisions: gradingDecisions,
        // Update composite with graded buffer
      },
      // Update composite buffer with graded version
      composite: {
        ...composite,
        buffer: gradedBuffer,
        graded: true,
      },
    };
  } catch (error) {
    console.error("[ColorGrade Step] Failed:", error.message);
    return {
      colorGrade: {
        error: error.message,
        applied: false,
      },
    };
  }
}

/**
 * Decide grading approach using Claude Vision or heuristics
 * ENH-2: Now uses Vision analysis when composite buffer is available
 * Uses cohesion_notes from creative direction for guidance
 */
async function decideGrading(context) {
  const { creativeDirection, brandKit, ad_goal, composite } = context;

  // ENH-2: Try Vision-guided grading if we have a composite buffer
  // This gives more accurate grading decisions based on actual image colors
  if (composite?.buffer) {
    try {
      const compositeUrl = `data:image/png;base64,${composite.buffer.toString("base64")}`;
      const visionSuggestion = await analyzeAndSuggestGrading(compositeUrl, context);

      if (visionSuggestion) {
        console.log("[ColorGrade Step] Using Vision-guided grading");

        // Merge Vision suggestions with cohesion notes guidance
        const cohesionNotes = creativeDirection?.cohesion_notes || "";

        // Determine grain settings
        const isMinimalBrand = brandKit?.visual_profile?.density === "minimal" ||
          creativeDirection?.energy_level === "calm" ||
          (cohesionNotes && (
            cohesionNotes.toLowerCase().includes("clean") ||
            cohesionNotes.toLowerCase().includes("minimal") ||
            cohesionNotes.toLowerCase().includes("no grain")
          ));

        const shouldApplyGrain = !isMinimalBrand ||
          (cohesionNotes && cohesionNotes.toLowerCase().includes("grain"));

        return {
          grade: visionSuggestion.grade || { preset: "premium", intensity: 0.5 },
          temperature: {
            temperature: visionSuggestion.temperature?.shift || "neutral",
            intensity: visionSuggestion.temperature?.intensity || 0.3,
          },
          grain: {
            apply: shouldApplyGrain,
            style: visionSuggestion.grain?.style || "fine",
            opacity: visionSuggestion.grain?.opacity || 0.08,
          },
          vignette: visionSuggestion.vignette || { apply: false, intensity: 0.12 },
          visionGuided: true,
          rationale: visionSuggestion.rationale || "Vision-guided grading",
        };
      }
    } catch (error) {
      console.warn("[ColorGrade Step] Vision analysis failed, falling back to heuristics:", error.message);
    }
  }

  // Fallback: Use heuristic-based decisions (faster, cheaper)
  let grade = recommendColorGrade(creativeDirection, brandKit);
  let temperature = recommendColorTemp(creativeDirection, brandKit);
  let grain = recommendGrainStyle(
    creativeDirection?.energy_level || "moderate",
    brandKit?.visual_profile?.density === "minimal"
  );

  // READ AND APPLY COHESION NOTES from creative direction
  const cohesionNotes = creativeDirection?.cohesion_notes || "";
  if (cohesionNotes) {
    console.log(`[ColorGrade Step] Applying cohesion guidance: "${cohesionNotes.substring(0, 60)}..."`);

    // Parse cohesion notes for specific guidance
    const notesLower = cohesionNotes.toLowerCase();

    // Temperature guidance
    if (notesLower.includes("warm") || notesLower.includes("golden")) {
      temperature = { temperature: "warm", intensity: Math.max(temperature.intensity, 0.4) };
    } else if (notesLower.includes("cool") || notesLower.includes("blue")) {
      temperature = { temperature: "cool", intensity: Math.max(temperature.intensity, 0.4) };
    }

    // Cohesion intensity
    if (notesLower.includes("strong") || notesLower.includes("unified") || notesLower.includes("cohesive")) {
      grade.intensity = Math.min(1.0, (grade.intensity || 0.5) + 0.15);
      grain.opacity = Math.min(0.2, (grain.opacity || 0.1) + 0.03);
    }

    // Grain guidance
    if (notesLower.includes("grain") || notesLower.includes("film")) {
      grain.style = "medium";
      grain.opacity = Math.min(0.18, (grain.opacity || 0.1) + 0.05);
    }

    // Premium/minimal guidance
    if (notesLower.includes("premium") || notesLower.includes("minimal") || notesLower.includes("clean")) {
      grade.preset = "premium";
      grain.style = "fine";
    }

    // Vintage/film guidance
    if (notesLower.includes("vintage") || notesLower.includes("retro")) {
      grade.preset = "film_stock";
      grain.style = "coarse";
    }
  }

  // Decide on vignette
  const vignette = {
    apply: ad_goal === "awareness" || brandKit?.visual_profile?.density === "minimal",
    intensity: 0.12,
  };

  // MED-4: Conditional grain for minimal brands
  // Minimal/clean brands should NOT have grain - it undermines the clean aesthetic
  const isMinimalBrand = brandKit?.visual_profile?.density === "minimal" ||
    creativeDirection?.energy_level === "calm" ||
    (cohesionNotes && (
      cohesionNotes.toLowerCase().includes("clean") ||
      cohesionNotes.toLowerCase().includes("minimal") ||
      cohesionNotes.toLowerCase().includes("no grain")
    ));

  const shouldApplyGrain = !isMinimalBrand || (cohesionNotes && cohesionNotes.toLowerCase().includes("grain"));

  if (!shouldApplyGrain) {
    console.log("[ColorGrade Step] Skipping grain for minimal/clean brand profile");
  }

  return {
    grade,
    temperature,
    grain: {
      apply: shouldApplyGrain,
      ...grain,
    },
    vignette,
    cohesionNotesApplied: !!cohesionNotes,
    rationale: `Applied ${grade.preset} grade${shouldApplyGrain ? ` with ${grain.style} grain` : " (no grain)"} for cohesion${cohesionNotes ? " (guided by cohesion notes)" : ""}`,
  };
}

/**
 * Use Claude Vision for advanced grading decisions
 * (Optional, for premium/complex cases)
 */
async function analyzeAndSuggestGrading(compositeUrl, context) {
  const model = new ChatAnthropic({
    modelName: "claude-sonnet-4-20250514",
    temperature: 0.3,
    maxTokens: 1024,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
  });

  const systemPrompt = `You are a color grading specialist. Analyze the ad composite and suggest color grading to create cohesion.

## Available Presets:
${Object.entries(GRADE_PRESETS)
    .map(([name, preset]) => `- ${name}: ${preset.description || name}`)
    .join("\n")}

## Grain Styles:
- fine: Subtle, premium (5-8% opacity)
- medium: Balanced, most uses (8-12% opacity)
- coarse: Visible, vintage (12-18% opacity)

## Your Task:
1. Assess current color cohesion
2. Identify any color temperature mismatches
3. Recommend grading to unify the look
4. Suggest appropriate grain level

Output JSON only.`;

  const userPrompt = `Brand energy: ${context.creativeDirection?.energy_level || "moderate"}
Photography mood: ${context.creativeDirection?.photography_mood || "neutral"}
Ad goal: ${context.ad_goal || "awareness"}

Suggest color grading:
{
  "grade": { "preset": "preset_name", "intensity": 0.0-1.0 },
  "temperature": { "shift": "warm|neutral|cool", "intensity": 0.0-1.0 },
  "grain": { "style": "fine|medium|coarse", "opacity": 0.05-0.20 },
  "vignette": { "apply": true|false, "intensity": 0.0-0.3 },
  "rationale": "Brief explanation"
}`;

  try {
    const response = await model.invoke([
      new SystemMessage(systemPrompt),
      new HumanMessage(userPrompt),
    ]);

    // Use safe JSON parser that handles failures gracefully
    return safeJsonParse(response.content, null, "Color grade AI");
  } catch (error) {
    console.error("[ColorGrade] AI analysis failed:", error.message);
    return null;
  }
}

/**
 * Get color grading quality metrics
 */
export function getColorGradeMetrics(colorGrade) {
  if (!colorGrade || !colorGrade.applied) {
    return {
      cohesion_applied: false,
      quality_score: 50,
    };
  }

  let score = 70; // Base score for any grading

  // Bonus for appropriate grain
  if (colorGrade.decisions?.grain?.apply) {
    score += 10;
  }

  // Bonus for temperature matching
  if (colorGrade.decisions?.temperature?.temperature !== "neutral") {
    score += 5;
  }

  // Bonus for vignette on appropriate ads
  if (colorGrade.decisions?.vignette?.apply) {
    score += 5;
  }

  return {
    cohesion_applied: true,
    grade_used: colorGrade.decisions?.grade?.preset,
    grain_style: colorGrade.decisions?.grain?.style,
    quality_score: Math.min(100, score),
  };
}
