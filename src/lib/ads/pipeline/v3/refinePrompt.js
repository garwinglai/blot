/**
 * Detect vague prompts and refine them with LLM.
 * Returns { isVague, refinedPrompt } for human-in-the-loop approval.
 */

import { generateTextWithFallback } from "@/lib/ai/router";

const VAGUE_WORD_COUNT = 12;
const VAGUE_INDICATORS = [
  /\b(create|make|generate)\s+(an?\s+)?(ad|creative|image)\b/i,
  /\b(more\s+)?leads\b/i,
  /\bfor\s+me\b/i,
  /\bgeneric\b/i,
];

function isLikelyVague(userQuery, wordCount) {
  if (!userQuery?.trim()) return false;
  const words = userQuery.trim().split(/\s+/).length;
  if (words > VAGUE_WORD_COUNT) return false;
  return VAGUE_INDICATORS.some((re) => re.test(userQuery));
}

/**
 * Check if prompt is vague and refine it.
 * @param {string} userQuery
 * @param {Object|null} brandKit
 * @returns {Promise<{ isVague: boolean, refinedPrompt?: string, displayMarkdown?: string }>}
 */
export async function refinePromptIfVague(userQuery, brandKit = null) {
  if (!userQuery?.trim()) return { isVague: false };

  const wordCount = userQuery.trim().split(/\s+/).length;
  if (!isLikelyVague(userQuery, wordCount)) return { isVague: false };

  const brandContext = brandKit
    ? `Brand: ${brandKit.business_name || "Unknown"}. ${brandKit.brand_voice?.length ? `Voice: ${brandKit.brand_voice.join(", ")}.` : ""} ${brandKit.visual_style_tags?.length ? `Style: ${brandKit.visual_style_tags.join(", ")}.` : ""}`
    : "";

  const { text } = await generateTextWithFallback("fast", {
    system: `You refine vague ad creation requests into detailed image-generation prompts. Output ONLY the refined prompt—no explanations, no quotes, no markdown. Include: headline text in quotes, subtext, CTA, layout (e.g. "headline top-center, CTA bottom"), colors/mood, and any specific elements. Keep it 2-4 sentences.`,
    prompt: `User request: "${userQuery}"\n${brandContext}\n\nRefined prompt:`,
    maxTokens: 300,
  });

  const refinedPrompt = text.trim().replace(/^["']|["']$/g, "");
  if (!refinedPrompt) return { isVague: false };

  return {
    isVague: true,
    refinedPrompt,
    displayMarkdown: `I've drafted a more detailed prompt for your ad:\n\n> ${refinedPrompt}\n\n**Approve** to generate with this prompt, or tell me what you'd like to change.`,
  };
}
