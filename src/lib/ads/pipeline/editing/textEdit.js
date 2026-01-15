/**
 * Text Editing
 *
 * Re-renders text layers when user changes copy.
 * Maintains all existing typography treatments.
 */

import { generateTypographyDecisions } from "../typography/decisions";
import { renderTypography } from "../typography/renderer";

/**
 * Edit text in an ad
 *
 * @param {Object} adContext - Original ad context
 * @param {Object} textChanges - Changes to apply
 * @param {string} textChanges.headline - New headline text
 * @param {string} textChanges.subhead - New subhead text
 * @param {string} textChanges.cta - New CTA text
 * @returns {Promise<Object>} Updated typography layers
 */
export async function editText(adContext, textChanges) {
  console.log("[TextEdit] Applying text changes...");

  const { copy, typography, canvas } = adContext;

  if (!copy || !typography) {
    throw new Error("Original copy and typography required for text editing");
  }

  // Build updated copy object
  const updatedCopy = {
    ...copy,
  };

  if (textChanges.headline !== undefined) {
    updatedCopy.headline = {
      ...copy.headline,
      full_text: textChanges.headline,
      // Re-parse lines if headline structure changed significantly
      lines: parseHeadlineLines(textChanges.headline, copy.headline),
    };
  }

  if (textChanges.subhead !== undefined) {
    updatedCopy.subhead = {
      ...copy.subhead,
      full_text: textChanges.subhead,
    };
  }

  if (textChanges.cta !== undefined) {
    updatedCopy.cta = {
      ...copy.cta,
      text: textChanges.cta,
    };
  }

  // Create updated context for typography decisions
  const updatedContext = {
    ...adContext,
    copy: updatedCopy,
  };

  try {
    // Regenerate typography decisions with new copy
    // but maintain similar treatment approach
    const newDecisions = await regenerateTypographyDecisions(
      updatedContext,
      typography.decisions
    );

    // Re-render typography layers
    const rendered = await renderTypography(newDecisions, canvas);

    console.log("[TextEdit] Text updated successfully");

    return {
      typography: {
        decisions: newDecisions,
        layers: rendered.layers,
        fontsUsed: rendered.fontsUsed,
        techniques: typography.techniques, // Keep same techniques
      },
      copy: updatedCopy,
    };
  } catch (error) {
    console.error("[TextEdit] Failed:", error.message);
    throw error;
  }
}

/**
 * Parse headline into lines based on original structure
 */
function parseHeadlineLines(newHeadline, originalHeadline) {
  if (!originalHeadline?.lines) {
    // Simple split by words if no original structure
    return [{ text: newHeadline }];
  }

  // Try to match original line structure
  const originalLineCount = originalHeadline.lines.length;
  const words = newHeadline.split(" ");

  if (originalLineCount === 1) {
    return [{ text: newHeadline }];
  }

  if (originalLineCount === 2) {
    // Split roughly in half for 2 lines
    const midpoint = Math.ceil(words.length / 2);
    return [
      { text: words.slice(0, midpoint).join(" ") },
      { text: words.slice(midpoint).join(" ") },
    ];
  }

  // For 3+ lines, distribute evenly
  const wordsPerLine = Math.ceil(words.length / originalLineCount);
  const lines = [];

  for (let i = 0; i < originalLineCount; i++) {
    const start = i * wordsPerLine;
    const end = start + wordsPerLine;
    const lineText = words.slice(start, end).join(" ");
    if (lineText) {
      lines.push({ text: lineText });
    }
  }

  return lines;
}

/**
 * Regenerate typography decisions while maintaining style
 */
async function regenerateTypographyDecisions(context, originalDecisions) {
  // Start with original decisions as base
  const newDecisions = JSON.parse(JSON.stringify(originalDecisions));

  const copy = context.copy;

  // Update headline lines with new text
  if (copy.headline && newDecisions.headline?.lines) {
    const newLines = copy.headline.lines || parseHeadlineLines(copy.headline.full_text, { lines: newDecisions.headline.lines });

    // Map new lines to existing style treatments
    newDecisions.headline.lines = newLines.map((line, index) => {
      const originalLine = newDecisions.headline.lines[index] || newDecisions.headline.lines[0];
      return {
        ...originalLine,
        text: line.text,
        // Recalculate if equal width is being used
        // (size will be adjusted in renderer)
      };
    });
  }

  // Update subhead text
  if (copy.subhead && newDecisions.subhead) {
    newDecisions.subhead.text = copy.subhead.full_text;
  }

  // Update CTA text
  if (copy.cta && newDecisions.cta) {
    newDecisions.cta.text = copy.cta.text;
  }

  return newDecisions;
}

/**
 * Quick text preview (for live editing)
 * Returns dimensions and basic layout without full render
 */
export function previewTextChange(typography, textChanges) {
  const preview = {
    headline: {
      originalLength: typography.decisions?.headline?.lines
        ?.map((l) => l.text)
        .join(" ").length || 0,
      newLength: textChanges.headline?.length || 0,
      fits: true,
    },
    subhead: {
      originalLength: typography.decisions?.subhead?.text?.length || 0,
      newLength: textChanges.subhead?.length || 0,
      fits: true,
    },
    cta: {
      originalLength: typography.decisions?.cta?.text?.length || 0,
      newLength: textChanges.cta?.length || 0,
      fits: true,
    },
  };

  // Check if new text is significantly longer
  const THRESHOLD = 1.5; // 50% longer triggers warning

  if (textChanges.headline && preview.headline.originalLength > 0) {
    preview.headline.fits = textChanges.headline.length / preview.headline.originalLength < THRESHOLD;
  }

  if (textChanges.subhead && preview.subhead.originalLength > 0) {
    preview.subhead.fits = textChanges.subhead.length / preview.subhead.originalLength < THRESHOLD;
  }

  if (textChanges.cta && preview.cta.originalLength > 0) {
    preview.cta.fits = textChanges.cta.length / preview.cta.originalLength < THRESHOLD;
  }

  preview.allFit = preview.headline.fits && preview.subhead.fits && preview.cta.fits;
  preview.warning = !preview.allFit
    ? "New text is significantly longer and may not fit the original layout"
    : null;

  return preview;
}
