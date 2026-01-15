/**
 * Step 4: Copy Generation
 *
 * Claude writes ad copy that FITS the layout:
 * - Character count constraints per line
 * - Intentional line breaks
 * - Emphasis words identified for typography treatment
 */

import { createChatModel } from "@/lib/ai/models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { parseJsonFromResponse } from "../utils/jsonParser";

const COPY_GENERATION_PROMPT = `You are writing ad copy that will be DESIGNED, not just typed.

## Brand:
{brand_summary}

## Goal:
{goal_analysis}

## Creative Direction:
Concept: {concept_type}
Energy: {energy_level}
Typography Energy: {headline_energy}

## Layout Constraints:
Headline max width: {headline_max_width} of canvas
Format: {format} ({width}x{height})

## CHARACTER LIMITS (CRITICAL - DO NOT EXCEED):
- Headline: Maximum {headline_max_chars} characters total
- Each headline line: Maximum {headline_line_chars} characters
- Subhead: Maximum {subhead_max_chars} characters total
- CTA: Maximum 15 characters

## Promo Text (if any): {promo_text}

## Custom Instructions: {custom_instructions}

## Words to AVOID (do NOT use these): {words_to_avoid}

## CRITICAL RULES:
1. HEADLINE: 2-5 words. One STRONG message. Not a sentence.
2. IDENTIFY the 1-2 words that carry emotional punch (for typography emphasis)
3. SUBHEAD: Optional. 5-12 words. Expands on headline.
4. CTA: 2-4 words. Action-oriented.
5. Write for the SPECIFIC brand voice, not generic marketing speak

## Bad Examples:
- "Discover The Ultimate Solution For Your Needs" ← Generic, long, meaningless
- "Quality You Can Trust" ← Cliché, says nothing
- "Shop Now and Save" ← Boring CTA

## Good Examples:
- "Your skin. Transformed." ← Clear, confident, specific
- "Stop guessing. Start knowing." ← Rhythm, contrast
- "Real ingredients. Real results." ← Repetition, bold claim
- "30% fewer breakouts" ← Specific, stat-driven

## Output JSON:
{
  "headline": {
    "full_text": "the complete headline",
    "lines": ["line 1", "line 2"],
    "emphasis_words": ["word1", "word2"],
    "emotion": "what feeling this evokes"
  },
  "subhead": {
    "full_text": "the complete subhead or null",
    "lines": ["line 1"],
    "enabled": boolean
  },
  "cta": {
    "text": "CTA text",
    "style": "button" | "link" | "arrow"
  },
  "promo": {
    "text": "formatted promo text or null",
    "emphasis": "the key number/percent",
    "enabled": boolean
  },
  "copy_reasoning": "why this copy works for this brand"
}

Write copy that sounds like the BRAND, not like an AI.`;

/**
 * Generate ad copy that fits the layout
 * @param {Object} context - Pipeline context
 * @returns {Promise<Object>} Copy data
 */
export async function generateCopy(context) {
  const {
    analysis,
    creativeDirection,
    layout,
    canvas,
    promo_text,
    custom_instructions,
    brandKit,
  } = context;

  const model = createChatModel();

  // Extract words to avoid from brand kit
  const wordsToAvoid = brandKit?.words_to_avoid?.filter(Boolean)?.slice(0, 10)?.join(", ") || "none";

  // Calculate character limits based on layout and canvas
  const headlineMaxWidth = layout.headline?.max_width || 0.5;
  const headlineWidthPx = headlineMaxWidth * canvas.width;
  // Estimate ~40px per character at typical headline font size (rough heuristic)
  const headlineLineChars = Math.floor(headlineWidthPx / 35);
  const headlineMaxChars = layout.headline?.max_chars || Math.min(50, headlineLineChars * 2); // 2 lines max
  const subheadMaxChars = layout.subhead?.max_chars || 80;

  const prompt = COPY_GENERATION_PROMPT
    .replace("{brand_summary}", JSON.stringify(analysis.brand_summary, null, 2))
    .replace("{goal_analysis}", JSON.stringify(analysis.goal_analysis, null, 2))
    .replace("{concept_type}", creativeDirection.concept_type)
    .replace("{energy_level}", creativeDirection.energy_level)
    .replace("{headline_energy}", creativeDirection.typography_direction?.headline_energy || "speak")
    .replace("{headline_max_width}", headlineMaxWidth)
    .replace("{headline_max_chars}", headlineMaxChars)
    .replace("{headline_line_chars}", headlineLineChars)
    .replace("{subhead_max_chars}", subheadMaxChars)
    .replace("{format}", canvas.aspect)
    .replace("{width}", canvas.width)
    .replace("{height}", canvas.height)
    .replace("{promo_text}", promo_text || "none")
    .replace("{custom_instructions}", custom_instructions || "none")
    .replace("{words_to_avoid}", wordsToAvoid);

  try {
    const response = await model.invoke([
      new SystemMessage("You are an expert copywriter. Write copy that sounds HUMAN and BRAND-SPECIFIC. Output ONLY valid JSON."),
      new HumanMessage(prompt),
    ]);

    // Use robust JSON parser that handles nested objects correctly
    const copy = parseJsonFromResponse(response.content, "Copy generation");

    // Post-process: validate and truncate copy if it exceeds limits
    if (copy.headline?.full_text) {
      copy.headline = validateAndTruncateCopy(
        copy.headline,
        headlineMaxChars,
        headlineLineChars,
        "headline"
      );
    }
    if (copy.subhead?.full_text) {
      copy.subhead = validateAndTruncateSubhead(copy.subhead, subheadMaxChars);
    }
    if (copy.cta?.text && copy.cta.text.length > 15) {
      console.log(`[Copy] CTA truncated from ${copy.cta.text.length} to 15 chars`);
      copy.cta.text = copy.cta.text.slice(0, 15).trim();
    }

    // Post-process promo if provided
    if (promo_text && !copy.promo?.enabled) {
      copy.promo = formatPromoText(promo_text);
    }

    console.log(`[Copy] Headline: "${copy.headline?.full_text}" (${copy.headline?.full_text?.length || 0} chars), CTA: "${copy.cta?.text}"`);

    return { copy };
  } catch (error) {
    console.error("[Copy] Failed:", error.message);

    // Return default copy based on brand
    return {
      copy: getDefaultCopy(analysis, promo_text),
    };
  }
}

/**
 * Format promo text for display
 */
function formatPromoText(promoText) {
  // Extract numbers/percentages
  const numberMatch = promoText.match(/(\d+%?)/);

  return {
    text: promoText.toUpperCase(),
    emphasis: numberMatch ? numberMatch[1] : null,
    enabled: true,
  };
}

/**
 * Get default copy when generation fails
 */
function getDefaultCopy(analysis, promo_text) {
  const brandName = analysis.brand_summary?.name || "Brand";
  const offering = analysis.brand_summary?.core_offering || "products";

  return {
    headline: {
      full_text: `Discover ${brandName}`,
      lines: ["Discover", brandName],
      emphasis_words: [brandName],
      emotion: "curiosity",
    },
    subhead: {
      full_text: `Premium ${offering} for you`,
      lines: [`Premium ${offering} for you`],
      enabled: true,
    },
    cta: {
      text: "Shop Now",
      style: "button",
    },
    promo: promo_text ? formatPromoText(promo_text) : { enabled: false },
    copy_reasoning: "Default copy based on brand name",
  };
}

/**
 * Validate and truncate headline copy if it exceeds character limits
 * @param {Object} headline - Headline object with full_text, lines, etc.
 * @param {number} maxChars - Maximum total characters
 * @param {number} maxLineChars - Maximum characters per line
 * @param {string} type - Type label for logging
 * @returns {Object} Validated/truncated headline
 */
function validateAndTruncateCopy(headline, maxChars, maxLineChars, type) {
  let { full_text, lines, emphasis_words, emotion } = headline;

  // Check if truncation needed
  if (full_text.length <= maxChars) {
    return headline;
  }

  console.log(`[Copy] ${type} truncated from ${full_text.length} to ${maxChars} chars`);

  // Truncate at word boundary
  let truncated = full_text.slice(0, maxChars);
  const lastSpace = truncated.lastIndexOf(" ");
  if (lastSpace > maxChars * 0.6) {
    truncated = truncated.slice(0, lastSpace);
  }
  truncated = truncated.trim();

  // Re-split into lines respecting line char limit
  const words = truncated.split(/\s+/);
  const newLines = [];
  let currentLine = "";

  for (const word of words) {
    // MED-5: Handle long words that exceed line char limit
    let processedWord = word;
    if (word.length > maxLineChars) {
      // Word is too long - try to hyphenate or truncate
      console.warn(`[Copy] Word "${word}" (${word.length} chars) exceeds line limit (${maxLineChars})`);

      // Simple hyphenation: split at reasonable point
      const splitPoint = Math.floor(maxLineChars * 0.8);
      if (word.length > splitPoint + 3) {
        // Only hyphenate if it makes sense
        const firstPart = word.slice(0, splitPoint) + "-";
        const secondPart = word.slice(splitPoint);
        if (currentLine) newLines.push(currentLine);
        newLines.push(firstPart);
        currentLine = secondPart.length <= maxLineChars ? secondPart : secondPart.slice(0, maxLineChars);
        console.log(`[Copy] Hyphenated: "${firstPart}" / "${currentLine}"`);
        continue;
      } else {
        // Just truncate if too short to hyphenate
        processedWord = word.slice(0, maxLineChars);
        console.log(`[Copy] Truncated long word to: "${processedWord}"`);
      }
    }

    const testLine = currentLine ? `${currentLine} ${processedWord}` : processedWord;
    if (testLine.length <= maxLineChars) {
      currentLine = testLine;
    } else {
      if (currentLine) newLines.push(currentLine);
      currentLine = processedWord;
    }
  }
  if (currentLine) newLines.push(currentLine);

  // Filter emphasis words to only include words that still exist
  const newEmphasis = emphasis_words?.filter((w) =>
    truncated.toLowerCase().includes(w.toLowerCase())
  ) || [];

  return {
    full_text: truncated,
    lines: newLines,
    emphasis_words: newEmphasis.length > 0 ? newEmphasis : [words[0]],
    emotion,
  };
}

/**
 * Validate and truncate subhead if it exceeds character limits
 */
function validateAndTruncateSubhead(subhead, maxChars) {
  let { full_text, lines, enabled } = subhead;

  if (!full_text || full_text.length <= maxChars) {
    return subhead;
  }

  console.log(`[Copy] Subhead truncated from ${full_text.length} to ${maxChars} chars`);

  // Truncate at word boundary
  let truncated = full_text.slice(0, maxChars);
  const lastSpace = truncated.lastIndexOf(" ");
  if (lastSpace > maxChars * 0.6) {
    truncated = truncated.slice(0, lastSpace);
  }
  truncated = truncated.trim();

  return {
    full_text: truncated,
    lines: [truncated],
    enabled,
  };
}
