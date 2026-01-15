/**
 * Typography Decision Framework
 *
 * Claude uses this to decide which typography treatments to apply.
 * This creates the "designed" feel vs "typed in a box" feel.
 */

import { ChatAnthropic } from "@langchain/anthropic";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { TREATMENTS, suggestTreatments, filterConflicts } from "./treatments";
import { selectPairing, getMixedFontSuggestion } from "../fonts/pairings";
import { FONTS } from "../fonts/library";
import { parseJsonFromResponse } from "../utils/jsonParser";

/**
 * Validate and correct font weight for a given font
 *
 * Many fonts only support a subset of weights (e.g., Bebas Neue only has 400).
 * This function finds the nearest available weight to prevent rendering failures.
 *
 * @param {string} fontName - Name of the font
 * @param {number} requestedWeight - Requested weight (100-900)
 * @returns {{ weight: number, corrected: boolean, originalWeight?: number }}
 */
function validateFontWeight(fontName, requestedWeight) {
  const font = FONTS[fontName];

  // If font not in library, assume weight is valid
  if (!font || !font.weights || font.weights.length === 0) {
    return { weight: requestedWeight, corrected: false };
  }

  // If requested weight is available, use it
  if (font.weights.includes(requestedWeight)) {
    return { weight: requestedWeight, corrected: false };
  }

  // Find nearest available weight
  const availableWeights = font.weights.sort((a, b) => a - b);
  let nearest = availableWeights[0];
  let minDiff = Math.abs(requestedWeight - nearest);

  for (const w of availableWeights) {
    const diff = Math.abs(requestedWeight - w);
    if (diff < minDiff) {
      minDiff = diff;
      nearest = w;
    }
  }

  console.warn(
    `[Typography] Font "${fontName}" doesn't support weight ${requestedWeight}, ` +
      `using nearest available: ${nearest} (available: ${availableWeights.join(", ")})`
  );

  return {
    weight: nearest,
    corrected: true,
    originalWeight: requestedWeight,
  };
}

/**
 * Detect the style/tone of copy text
 * Used to inform typography treatment selection
 *
 * @param {string} text - Copy text to analyze
 * @returns {string} Copy style: "urgent", "elegant", "playful", "bold", or "neutral"
 */
function detectCopyStyle(text) {
  if (!text) return "neutral";

  const lower = text.toLowerCase();
  const upper = text.toUpperCase();

  // Check for urgent/sales language
  const urgentPatterns = [
    /\d+%\s*(off|discount|save)/i,
    /limited\s*(time|offer|edition)/i,
    /now|today|hurry|last\s*chance/i,
    /sale|deal|offer/i,
    /free\s*(shipping|delivery|trial)/i,
  ];
  if (urgentPatterns.some((p) => p.test(text))) {
    return "urgent";
  }

  // Check for elegant/luxury language
  const elegantPatterns = [
    /premium|luxury|exclusive|refined|sophisticated/i,
    /artisan|crafted|curated|bespoke/i,
    /timeless|elegant|exquisite/i,
  ];
  if (elegantPatterns.some((p) => p.test(text))) {
    return "elegant";
  }

  // Check for playful language
  const playfulPatterns = [
    /fun|play|enjoy|love|wow|yay|boom/i,
    /![^.]*!/,  // Multiple exclamation marks
    /\?.*\?/,   // Multiple question marks
  ];
  if (playfulPatterns.some((p) => p.test(text))) {
    return "playful";
  }

  // Check for bold/impact language
  const boldPatterns = [
    /best|#1|number\s*one|top|ultimate|maximum/i,
    /power|strong|bold|unstoppable/i,
  ];
  if (boldPatterns.some((p) => p.test(text))) {
    return "bold";
  }

  // Check if mostly uppercase (intentional shouting)
  if (text === upper && text.length > 3) {
    return "bold";
  }

  return "neutral";
}

/**
 * Generate typography decisions for ad copy
 *
 * @param {Object} context - Pipeline context
 * @returns {Promise<Object>} Typography decision spec
 */
export async function generateTypographyDecisions(context) {
  let {
    copy,
    creativeDirection,
    layout,
    brandKit,
    canvas,
  } = context;

  console.log("[Typography] Generating typography decisions...");

  // Validate canvas dimensions - required for size calculations
  if (!canvas?.width || !canvas?.height) {
    console.warn("[Typography] Missing canvas dimensions, using defaults (1080x1080)");
    canvas = { width: 1080, height: 1080 };
  }

  // Get base font pairing based on brand energy
  const brandEnergy = creativeDirection?.energy_level || "moderate";
  const basePairing = selectPairing(brandEnergy, {
    industry: brandKit?.industry,
  });

  // Get brand colors for text
  const brandColors = brandKit?.colors || [];
  const primaryColor = brandColors.find((c) => c.role === "primary")?.hex || "#000000";
  const accentColor = brandColors.find((c) => c.role === "accent")?.hex || primaryColor;

  // Use Claude to make typography decisions
  const model = new ChatAnthropic({
    modelName: "claude-sonnet-4-20250514",
    temperature: 0.7,
    maxTokens: 2048,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
  });

  // Get suggested treatments based on brand and copy
  const suggestedTreatments = suggestTreatments({
    brandEnergy,
    copyLength: (copy?.headline?.full_text || "").length < 30 ? "short" : "long",
    hasHero: !!context.hero?.image_url,
    isPremium: brandEnergy === "premium" || brandEnergy === "elegant",
    adGoal: creativeDirection?.ad_goal || "awareness",
    copyStyle: detectCopyStyle(copy?.headline?.full_text),
  });

  const systemPrompt = `You are a senior typographer and creative director at a top advertising agency. Your job is to transform plain ad copy into DESIGNED typography that looks crafted, not typed.

## Key Principles:
1. NEVER use default/uniform styling - every piece of text needs intentional treatment
2. Create CLEAR HIERARCHY - the most important word(s) should be INSTANTLY obvious
3. Use 3-5 typography techniques together for visual interest
4. Create DRAMATIC SIZE VARIATION - don't be subtle, make sizes noticeably different
5. Make it look like a designer spent serious time on it

## Available Treatments (pick 3-5):
- equal_width: Lines form visual block (great for stacked headlines)
- text_behind: Text goes behind product (premium depth effect)
- shadow: Drop shadow on key words (lifts text off background)
- long_shadow: Extended 45° shadow for modern depth effect (bold/energetic)
- neon_glow: Bright colored glow around text (energetic/playful)
- mixed_fonts: Different fonts for different words (contrast/interest)
- mixed_colors: Key words in accent color (hierarchy + energy)
- mixed_weights: Light vs black weight contrast (e.g., 300 vs 900)
- mixed_case: UPPERCASE and lowercase mixed strategically
- spaced_out: W I D E   S P A C I N G (premium/luxury feel)
- tight_line_height: Lines almost touching (visual block)
- outline: Stroke only, no fill (artistic/bold)
- gradient_fill: Text filled with gradient (premium effect)

## Suggested treatments for this brand: ${suggestedTreatments.join(", ")}

## CRITICAL: Hero Word Selection
Analyze the headline and identify the 1-2 MOST IMPACTFUL words. Consider:
- What word carries the main message/emotion?
- Numbers, percentages, benefits (e.g., "50%", "FREE", "BEST")
- Product name or key differentiator
- Action words that drive response
- The word that would make someone stop scrolling

## CRITICAL: Size Variation
Use these sizeMultiplier values for dramatic hierarchy:
- Hero word(s): 2.0 to 3.0 (should be BIG and attention-grabbing)
- Supporting important words: 1.25 to 1.5
- Regular text: 0.75 to 1.0
- Small/subtle text: 0.5 to 0.75

DO NOT make all lines the same size. Create OBVIOUS visual hierarchy.

## Input Context:
- Brand energy: ${brandEnergy}
- Primary font: ${basePairing.primary}
- Secondary font: ${basePairing.secondary}
- Primary color: ${primaryColor}
- Accent color: ${accentColor}
- Has hero image: ${context.hero?.image_url ? "yes" : "no"}
- Canvas: ${canvas.width}x${canvas.height}

Output JSON with per-line treatment decisions.`;

  const userPrompt = `Transform this ad copy into crafted typography:

HEADLINE: ${copy?.headline?.full_text || ""}
SUBHEAD: ${copy?.subhead?.full_text || ""}
CTA: ${copy?.cta?.text || ""}

## Step 1: Identify Hero Word(s)
First, analyze the headline and identify the 1-2 MOST IMPACTFUL words that should grab attention.
Explain WHY these words matter most for this ad.

## Step 2: Design Typography
For each line/word, decide:
- Which font (${basePairing.primary} or ${basePairing.secondary})?
- Which weight (use 300-400 for thin, 700-900 for bold)?
- Which color (use ${primaryColor} for main, ${accentColor} for emphasis)?
- Which case (uppercase creates impact, lowercase is friendlier)?
- Letter spacing (tight, normal, wide, ultra_wide)?
- sizeMultiplier (0.5 to 3.0 - BE DRAMATIC with hero words!)
- Any special effect (shadow, long_shadow, neon_glow, outline, gradient)?

## Step 3: Output JSON
{
  "hero_word_analysis": {
    "hero_words": ["word1", "word2"],
    "reasoning": "Why these words are most important"
  },
  "headline": {
    "treatments": ["tight_line_height", "mixed_colors", "shadow"],
    "lines": [
      {
        "text": "YOUR PUP DESERVES",
        "font": "${basePairing.secondary}",
        "weight": 400,
        "color": "#FFFFFF",
        "case": "uppercase",
        "letterSpacing": "tight",
        "lineHeight": 0.9,
        "sizeMultiplier": 0.8
      },
      {
        "text": "STYLE",
        "font": "${basePairing.primary}",
        "weight": 700,
        "color": "${accentColor}",
        "case": "uppercase",
        "letterSpacing": "normal",
        "shadow": { "color": "rgba(0,0,0,0.4)", "blur": 20, "y": 6 },
        "isHeroWord": true,
        "sizeMultiplier": 2.5
      }
    ],
    "behindProduct": false,
    "stacked": true
  },
  "subhead": {
    "text": "Premium pet accessories",
    "font": "${basePairing.secondary}",
    "weight": 300,
    "color": "rgba(255,255,255,0.85)",
    "letterSpacing": "wide",
    "sizeMultiplier": 0.35
  },
  "cta": {
    "text": "Shop Now",
    "font": "${basePairing.secondary}",
    "weight": 600,
    "color": "#FFFFFF",
    "background": "${primaryColor}",
    "padding": { "x": 24, "y": 12 },
    "borderRadius": 8
  },
  "rationale": "Brief explanation of typography choices and how they support the message"
}`;

  try {
    const response = await model.invoke([
      new SystemMessage(systemPrompt),
      new HumanMessage(userPrompt),
    ]);

    // Use robust JSON parser that handles nested objects correctly
    const decisions = parseJsonFromResponse(response.content, "Typography decisions");

    console.log(`[Typography] Applied treatments: ${decisions.headline?.treatments?.join(", ")}`);
    console.log(`[Typography] Rationale: ${decisions.rationale}`);

    // Validate and enhance decisions
    const enhanced = enhanceDecisions(decisions, context);

    return enhanced;
  } catch (error) {
    console.error("[Typography] Decision generation failed:", error.message);

    // Return fallback decisions
    return generateFallbackDecisions(context, basePairing, primaryColor, accentColor);
  }
}

/**
 * Enhance and validate typography decisions
 */
function enhanceDecisions(decisions, context) {
  const { canvas, layout } = context;

  // Calculate actual font sizes based on canvas and layout
  if (decisions.headline?.lines) {
    decisions.headline.lines = decisions.headline.lines.map((line, index) => {
      // Base size calculation
      let baseSize = Math.round(canvas.width * 0.08); // ~86px for 1080px canvas

      // Apply size multiplier if specified
      if (line.sizeMultiplier) {
        baseSize = Math.round(baseSize * line.sizeMultiplier);
      } else if (line.isHeroWord) {
        baseSize = Math.round(baseSize * 2);
      }

      // Validate and correct font weight
      const requestedWeight = line.weight || 700;
      const fontName = line.font || "Inter";
      const weightValidation = validateFontWeight(fontName, requestedWeight);

      return {
        ...line,
        fontSize: baseSize,
        fontWeight: weightValidation.weight,
        _weightCorrected: weightValidation.corrected,
        _originalWeight: weightValidation.originalWeight,
        // Ensure letter spacing is a valid value
        letterSpacing: normalizeLetterSpacing(line.letterSpacing),
        lineHeight: line.lineHeight || 0.9,
      };
    });
  }

  // Calculate subhead size and validate font weight
  if (decisions.subhead) {
    decisions.subhead.fontSize = Math.round(canvas.width * 0.025); // ~27px for 1080px

    // Validate subhead font weight
    const subheadFont = decisions.subhead.font || "Inter";
    const subheadWeight = decisions.subhead.weight || decisions.subhead.fontWeight || 400;
    const subheadWeightValidation = validateFontWeight(subheadFont, subheadWeight);
    decisions.subhead.fontWeight = subheadWeightValidation.weight;
  }

  // Calculate CTA size and validate font weight
  if (decisions.cta) {
    decisions.cta.fontSize = Math.round(canvas.width * 0.02); // ~22px for 1080px

    // Validate CTA font weight
    const ctaFont = decisions.cta.font || "Inter";
    const ctaWeight = decisions.cta.weight || decisions.cta.fontWeight || 600;
    const ctaWeightValidation = validateFontWeight(ctaFont, ctaWeight);
    decisions.cta.fontWeight = ctaWeightValidation.weight;
  }

  // Calculate positions based on layout
  // Note: layout uses max_width, not width
  if (layout?.headline) {
    decisions.headline.position = {
      x: Math.round(layout.headline.x * canvas.width),
      y: Math.round(layout.headline.y * canvas.height),
      maxWidth: Math.round((layout.headline.max_width || 0.5) * canvas.width),
    };
  }

  if (layout?.subhead) {
    decisions.subhead.position = {
      x: Math.round(layout.subhead.x * canvas.width),
      y: Math.round(layout.subhead.y * canvas.height),
      maxWidth: Math.round((layout.subhead.max_width || 0.4) * canvas.width),
    };
  }

  if (layout?.cta) {
    decisions.cta.position = {
      x: Math.round(layout.cta.x * canvas.width),
      y: Math.round(layout.cta.y * canvas.height),
    };
  }

  return decisions;
}

/**
 * Normalize letter spacing value
 */
function normalizeLetterSpacing(value) {
  const mappings = {
    tight: "-0.03em",
    normal: "0",
    wide: "0.1em",
    ultra_wide: "0.3em",
  };

  if (typeof value === "string") {
    return mappings[value] || value;
  }

  return mappings.normal;
}

/**
 * Generate fallback typography decisions when Claude fails
 */
function generateFallbackDecisions(context, pairing, primaryColor, accentColor) {
  const { copy, canvas, layout } = context;
  const headline = copy?.headline?.full_text || "";
  const words = headline.split(" ");

  // Simple fallback: last word is hero word
  const heroWord = words[words.length - 1];
  const supportingWords = words.slice(0, -1).join(" ");

  // Validate font weights for pairing fonts
  const primaryWeightValidation = validateFontWeight(
    pairing.primary,
    pairing.primaryWeight || 700
  );
  const secondaryWeightValidation = validateFontWeight(
    pairing.secondary,
    pairing.secondaryWeight || 400
  );

  return {
    headline: {
      treatments: [TREATMENTS.TIGHT_LINE_HEIGHT, TREATMENTS.MIXED_COLORS],
      lines: [
        {
          text: supportingWords.toUpperCase(),
          font: pairing.secondary,
          fontWeight: secondaryWeightValidation.weight,
          fontSize: Math.round(canvas.width * 0.05),
          color: "#FFFFFF",
          letterSpacing: "-0.02em",
          lineHeight: 0.9,
        },
        {
          text: heroWord.toUpperCase(),
          font: pairing.primary,
          fontWeight: primaryWeightValidation.weight,
          fontSize: Math.round(canvas.width * 0.12),
          color: accentColor,
          letterSpacing: "0",
          lineHeight: 0.9,
          isHeroWord: true,
        },
      ],
      stacked: true,
      position: layout?.headline
        ? {
            x: Math.round(layout.headline.x * canvas.width),
            y: Math.round(layout.headline.y * canvas.height),
            maxWidth: Math.round((layout.headline.max_width || 0.5) * canvas.width),
          }
        : { x: 40, y: 100, maxWidth: 500 },
    },
    subhead: {
      text: copy?.subhead?.full_text || "",
      font: pairing.secondary,
      fontWeight: validateFontWeight(pairing.secondary, 400).weight,
      fontSize: Math.round(canvas.width * 0.025),
      color: "rgba(255,255,255,0.85)",
      letterSpacing: "0.02em",
      position: layout?.subhead
        ? {
            x: Math.round(layout.subhead.x * canvas.width),
            y: Math.round(layout.subhead.y * canvas.height),
            maxWidth: Math.round((layout.subhead.max_width || 0.4) * canvas.width),
          }
        : { x: 40, y: 400, maxWidth: 400 },
    },
    cta: {
      text: copy?.cta?.text || "Learn More",
      font: pairing.secondary,
      fontWeight: validateFontWeight(pairing.secondary, 600).weight,
      fontSize: Math.round(canvas.width * 0.02),
      color: "#FFFFFF",
      background: primaryColor,
      padding: { x: 24, y: 12 },
      borderRadius: 8,
      position: layout?.cta
        ? {
            x: Math.round(layout.cta.x * canvas.width),
            y: Math.round(layout.cta.y * canvas.height),
          }
        : { x: 40, y: 500 },
    },
    rationale: "Fallback typography with basic hierarchy",
  };
}

/**
 * Analyze copy to identify emphasis words
 */
export function analyzeEmphasisWords(copy) {
  const headline = copy?.headline?.full_text || "";
  const words = headline.split(" ");

  // Simple heuristics for emphasis:
  // - Numbers/percentages
  // - ALL CAPS words
  // - Short punchy words
  // - Last word often key

  const emphasisWords = [];

  for (const word of words) {
    // Check for numbers/percentages
    if (/\d+%?/.test(word)) {
      emphasisWords.push({ word, reason: "number/stat" });
    }
    // Check for already uppercase (intentional emphasis)
    else if (word === word.toUpperCase() && word.length > 2) {
      emphasisWords.push({ word, reason: "all_caps" });
    }
    // Short punchy words that are often key
    else if (["NOW", "FREE", "NEW", "SALE", "BEST", "TOP", "PRO"].includes(word.toUpperCase())) {
      emphasisWords.push({ word, reason: "action_word" });
    }
  }

  // Last word is often the punch line
  if (words.length > 1 && !emphasisWords.find((e) => e.word === words[words.length - 1])) {
    emphasisWords.push({ word: words[words.length - 1], reason: "final_word" });
  }

  return emphasisWords;
}
