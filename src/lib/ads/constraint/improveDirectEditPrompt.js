/**
 * improveDirectEditPrompt
 * Uses an LLM to turn a raw user edit request into an image-model-ready prompt
 * with preservation instructions and element-specific references.
 *
 * Prevents unintended edits by adding constraints like "do not move product",
 * "keep hearts in place", "preserve layout".
 */

import { generateTextWithFallback } from "@/lib/ai";

const SYSTEM_PROMPT = `You are an expert at writing precise image-edit prompts for AI image models. The user gave a brief edit instruction; your job is to expand it into a model-ready prompt that:

1. States the requested change clearly (e.g. "change the headline to red", "remove the watermark")
2. When the request targets MULTIPLE instances (e.g. "remove animals", "change all text"), emphasize "ALL" and enumerate/count instances from the image description (e.g. "remove all 3 birds" not just "remove the birds"). The image model may only process the first match otherwise.
3. Adds PRESERVATION INSTRUCTIONS so the model only edits what was asked — include phrases like: "do not move the product", "keep all other elements in place", "preserve the layout", "keep the background as-is", "do not alter anything else"
4. Uses element-specific references from the image description when available (e.g. "the headline in the top-left", "the blue CTA button")
5. Keeps the output to 2-4 sentences. No preamble, no explanations. Output ONLY the improved prompt text.`;

/**
 * Improve a raw user edit request into an image-model-ready prompt.
 * @param {Object} params
 * @param {string} params.user_request - Raw user instruction (e.g. "change the text to red")
 * @param {string} [params.imageDescription] - Vision analysis of the image (from describeImageForEdits)
 * @returns {Promise<string>} Improved prompt with preservation instructions
 */
export async function improveDirectEditPrompt({ user_request, imageDescription }) {
  if (!user_request?.trim()) return user_request || "";

  const userPrompt = imageDescription?.trim()
    ? `User request: "${user_request}"

Image analysis (use for element-specific references):
${imageDescription}

Write the improved prompt:`
    : `User request: "${user_request}"

Write the improved prompt (add preservation instructions for elements not being changed):`;

  try {
    const { text } = await generateTextWithFallback("fast", {
      system: SYSTEM_PROMPT,
      prompt: userPrompt,
      maxTokens: 256,
    });

    const improved = (text || "").trim();
    if (!improved) return user_request;

    // Reject LLM output that looks like a refusal or meta-comment
    const refusalPattern = /^(I (can't|cannot|won't|will not)|Sorry|I'm unable)/i;
    if (refusalPattern.test(improved)) return user_request;

    return improved;
  } catch (err) {
    console.error("[improveDirectEditPrompt] LLM failed:", err.message);
    return user_request;
  }
}
