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
 * Check if text contains promotional keywords that serve as a CTA
 * Used to prevent duplicate CTA elements (promo badge + CTA button)
 *
 * @param {string} text - Text to check
 * @returns {boolean} - True if text contains promotional CTA-like keywords
 */
function isPromotionalText(text) {
  if (!text) return false;
  const promotionalKeywords = [
    'shop', 'buy', 'get', 'order', 'save', 'sale', 'off', 'now',
    'free', 'deal', 'discount', 'limited', 'today', 'act', 'grab',
    'claim', 'unlock', 'try', 'start', 'join', 'sign up', 'subscribe'
  ];
  const lowerText = text.toLowerCase();
  return promotionalKeywords.some(kw => lowerText.includes(kw));
}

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

  // Get brand colors for text - prioritize using actual brand colors
  const brandColors = brandKit?.colors || [];
  const primaryBrandColor = brandColors.find((c) => c.role === "primary")?.hex;
  const accentBrandColor = brandColors.find((c) => c.role === "accent")?.hex;

  // Derive text colors intelligently from brand or visual profile
  // Priority: 1) Brand primary, 2) Brand accent, 3) Visual profile dominant, 4) Smart default
  const visualProfile = brandKit?.visual_profile || {};
  const dominantColor = visualProfile.dominant_color || visualProfile.primary_color;

  // Determine if we're likely on a light or dark background based on brand mood
  const backgroundMood = creativeDirection?.color_approach?.background_mood || "neutral";
  const isLikelyLightBg = backgroundMood === "warm" || backgroundMood === "neutral";

  // Choose text color: use brand color if available, otherwise derive from background mood
  const primaryColor = primaryBrandColor ||
    accentBrandColor ||
    dominantColor ||
    (isLikelyLightBg ? "#1A1A1A" : "#FFFFFF"); // Dark text on light, light text on dark

  const accentColor = accentBrandColor ||
    primaryBrandColor ||
    (isLikelyLightBg ? "#2D2D2D" : "#F5F5F5");

  console.log(`[Typography] Using text colors: primary=${primaryColor}, accent=${accentColor} (from ${primaryBrandColor ? "brand" : "derived"})`);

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

  // Get available weights for each font (so Claude knows what's valid)
  const primaryFontWeights = FONTS[basePairing.primary]?.weights || [400, 700];
  const secondaryFontWeights = FONTS[basePairing.secondary]?.weights || [400, 700];

  // Determine thin/bold weights based on what's actually available
  const primaryThinWeight = primaryFontWeights.find(w => w <= 400) || primaryFontWeights[0];
  const primaryBoldWeight = primaryFontWeights.find(w => w >= 700) || primaryFontWeights[primaryFontWeights.length - 1];
  const secondaryThinWeight = secondaryFontWeights.find(w => w <= 400) || secondaryFontWeights[0];
  const secondaryBoldWeight = secondaryFontWeights.find(w => w >= 700) || secondaryFontWeights[secondaryFontWeights.length - 1];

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
- Primary font: ${basePairing.primary} (available weights: ${primaryFontWeights.join(", ")})
- Secondary font: ${basePairing.secondary} (available weights: ${secondaryFontWeights.join(", ")})
- Primary color: ${primaryColor}
- Accent color: ${accentColor}
- Has hero image: ${context.hero?.image_url ? "yes" : "no"}
- Canvas: ${canvas.width}x${canvas.height}

IMPORTANT: Only use weights that are listed above for each font. Do NOT request weights that aren't available.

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
- Which weight? Use ONLY available weights:
  - ${basePairing.primary}: thin=${primaryThinWeight}, bold=${primaryBoldWeight} (available: ${primaryFontWeights.join(", ")})
  - ${basePairing.secondary}: thin=${secondaryThinWeight}, bold=${secondaryBoldWeight} (available: ${secondaryFontWeights.join(", ")})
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

    // CRITICAL: Ensure subhead.text is populated from copy data
    // Claude may not include this in the response, causing subhead to not render
    if (!decisions.subhead.text && context.copy?.subhead?.full_text) {
      decisions.subhead.text = context.copy.subhead.full_text;
      console.log(`[Typography] Populated subhead.text from copy: "${decisions.subhead.text.substring(0, 50)}..."`);
    }
  } else if (context.copy?.subhead?.full_text) {
    // If Claude didn't include subhead at all but copy has it, create minimal subhead
    decisions.subhead = {
      text: context.copy.subhead.full_text,
      font: "Inter",
      fontWeight: 400,
      fontSize: Math.round(canvas.width * 0.025),
      color: "rgba(255,255,255,0.85)",
      letterSpacing: "0.02em",
    };
    console.log(`[Typography] Created subhead from copy (Claude omitted it)`);
  }

  // Check if promo badge will serve as the main CTA (mutual exclusivity)
  const promoText = context.copy?.promo?.text;
  const promoEnabled = context.copy?.promo?.enabled;
  const promoIsMainCTA = promoEnabled && promoText && isPromotionalText(promoText);

  if (promoIsMainCTA) {
    console.log(`[Typography] Promo badge "${promoText}" contains CTA keywords - skipping separate CTA button`);
  }

  // Calculate CTA size and validate font weight
  // Skip CTA if promo badge is serving as the main CTA
  if (decisions.cta && !promoIsMainCTA) {
    decisions.cta.fontSize = Math.round(canvas.width * 0.02); // ~22px for 1080px

    // Validate CTA font weight
    const ctaFont = decisions.cta.font || "Inter";
    const ctaWeight = decisions.cta.weight || decisions.cta.fontWeight || 600;
    const ctaWeightValidation = validateFontWeight(ctaFont, ctaWeight);
    decisions.cta.fontWeight = ctaWeightValidation.weight;

    // Ensure CTA text is populated from copy data
    if (!decisions.cta.text && context.copy?.cta?.text) {
      decisions.cta.text = context.copy.cta.text;
    }
  } else if (context.copy?.cta?.text && !promoIsMainCTA) {
    // If Claude didn't include CTA at all but copy has it, create minimal CTA
    // Only if promo badge isn't already serving as CTA
    decisions.cta = {
      text: context.copy.cta.text,
      font: "Inter",
      fontWeight: 600,
      fontSize: Math.round(canvas.width * 0.02),
      color: "#FFFFFF",
      background: context.brandKit?.primary_color || "#000000",
      padding: { x: 24, y: 12 },
      borderRadius: 8,
    };
    console.log(`[Typography] Created CTA from copy (Claude omitted it)`);
  } else if (promoIsMainCTA && decisions.cta) {
    // Remove CTA if promo is serving as main CTA
    decisions.cta = null;
  }

  // Calculate positions based on layout
  // Note: layout uses max_width, not width
  // FIX: Apply position clamping and safe maxWidth calculation
  const RIGHT_MARGIN = 40; // Minimum margin from right edge
  const TOP_MARGIN = 0.08; // 8% from top for text (accounts for baseline)
  const BOTTOM_MARGIN = 0.92; // 92% max Y position

  if (layout?.headline) {
    // Clamp positions to safe zone for text
    const safeX = Math.max(0.05, Math.min(0.95, layout.headline.x));
    const safeY = Math.max(TOP_MARGIN, Math.min(BOTTOM_MARGIN, layout.headline.y));

    const posX = Math.round(safeX * canvas.width);
    const posY = Math.round(safeY * canvas.height);

    // Safe maxWidth: don't exceed canvas minus position minus margin
    const requestedMaxWidth = Math.round((layout.headline.max_width || 0.5) * canvas.width);
    const safeMaxWidth = Math.min(requestedMaxWidth, canvas.width - posX - RIGHT_MARGIN);

    decisions.headline.position = {
      x: posX,
      y: posY,
      maxWidth: safeMaxWidth,
    };
  }

  if (layout?.subhead) {
    // Clamp positions to safe zone for text
    const safeX = Math.max(0.05, Math.min(0.95, layout.subhead.x));
    const safeY = Math.max(TOP_MARGIN, Math.min(BOTTOM_MARGIN, layout.subhead.y));

    const posX = Math.round(safeX * canvas.width);
    const posY = Math.round(safeY * canvas.height);

    // Safe maxWidth: don't exceed canvas minus position minus margin
    const requestedMaxWidth = Math.round((layout.subhead.max_width || 0.4) * canvas.width);
    const safeMaxWidth = Math.min(requestedMaxWidth, canvas.width - posX - RIGHT_MARGIN);

    decisions.subhead.position = {
      x: posX,
      y: posY,
      maxWidth: safeMaxWidth,
    };
  }

  if (layout?.cta) {
    // Clamp CTA positions
    const safeX = Math.max(0.05, Math.min(0.95, layout.cta.x));
    const safeY = Math.max(0.1, Math.min(0.95, layout.cta.y));

    decisions.cta.position = {
      x: Math.round(safeX * canvas.width),
      y: Math.round(safeY * canvas.height),
    };
  }

  // Add promo badge if copy has promo data and layout has promo_badge position
  if (context.copy?.promo?.enabled && context.copy.promo.text) {
    const promoBadge = layout?.promo_badge || {};
    const promoStyle = promoBadge.style || "circle";

    decisions.promo = {
      text: context.copy.promo.text,
      emphasis: context.copy.promo.emphasis, // The key number like "10%"
      enabled: true,
      style: promoStyle,
      font: "Inter",
      fontWeight: 800,
      fontSize: Math.round(canvas.width * 0.022), // ~24px for 1080px canvas
      color: "#FFFFFF",
      background: context.brandKit?.primary_color || "#FF0000",
      position: promoBadge.x !== undefined && promoBadge.y !== undefined
        ? {
            x: Math.round(promoBadge.x * canvas.width),
            y: Math.round(promoBadge.y * canvas.height),
          }
        : { x: Math.round(canvas.width * 0.85), y: Math.round(canvas.height * 0.15) },
    };
    console.log(`[Typography] Added promo badge: "${context.copy.promo.text}" (style: ${promoStyle})`);
  }

  // FIX: Validate positions to prevent overlapping elements
  decisions = validateAndFixPositions(decisions, canvas);

  return decisions;
}

/**
 * Validate and fix text element positions to prevent overlapping
 * FIX: Collision detection and auto-adjustment
 */
function validateAndFixPositions(decisions, canvas) {
  const MIN_GAP = 20; // Minimum pixels between elements

  // Estimate headline height based on lines and font sizes
  let headlineHeight = 0;
  if (decisions.headline?.lines) {
    for (const line of decisions.headline.lines) {
      const fontSize = line.fontSize || 48;
      const lineHeight = line.lineHeight || 1.1;
      headlineHeight += fontSize * lineHeight;
    }
  }

  const headlineTop = decisions.headline?.position?.y || 100;
  const headlineBottom = headlineTop + headlineHeight;

  // Check subhead collision with headline
  if (decisions.subhead?.position && headlineHeight > 0) {
    const subheadTop = decisions.subhead.position.y;
    if (subheadTop < headlineBottom + MIN_GAP) {
      console.log(`[Typography] Fixing overlap: subhead ${subheadTop}px < headline bottom ${Math.round(headlineBottom)}px`);
      decisions.subhead.position.y = Math.round(headlineBottom + MIN_GAP);
    }
  }

  // Check CTA collision with subhead
  if (decisions.cta?.position && decisions.subhead?.position) {
    const subheadFontSize = decisions.subhead.fontSize || 24;
    const subheadBottom = decisions.subhead.position.y + subheadFontSize * 1.2;
    const ctaTop = decisions.cta.position.y;
    if (ctaTop < subheadBottom + MIN_GAP) {
      console.log(`[Typography] Fixing overlap: CTA ${ctaTop}px < subhead bottom ${Math.round(subheadBottom)}px`);
      decisions.cta.position.y = Math.round(subheadBottom + MIN_GAP);
    }
  }

  // Ensure nothing goes below canvas (with margin)
  const maxY = canvas.height - 50; // 50px bottom margin
  if (decisions.cta?.position?.y > maxY) {
    console.log(`[Typography] Clamping CTA to canvas bottom: ${decisions.cta.position.y}px > ${maxY}px`);
    decisions.cta.position.y = maxY;
  }
  if (decisions.subhead?.position?.y > maxY - 40) {
    console.log(`[Typography] Clamping subhead to canvas bottom`);
    decisions.subhead.position.y = maxY - 40;
  }

  return decisions;
}

/**
 * Normalize letter spacing value
 * Updated: tight now maps to 0 (was -0.03em) to prevent letter overlap
 */
function normalizeLetterSpacing(value) {
  const mappings = {
    tight: "0",           // Changed: was -0.03em, now 0 (no overlap risk)
    snug: "-0.01em",      // New: very subtle tightening that's safe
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
