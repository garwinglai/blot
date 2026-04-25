/**
 * Industry classifier — maps free-text AI industry output to one of Blot's
 * 28 curated industry labels (playbooks/industriesMeta.js).
 *
 * Runs as a post-step after analyzeBrandFromContent. Takes the AI's rough
 * free-text industry (e.g. "winter sports retail") and picks the closest
 * match from our canonical list, OR returns null when no match is confident.
 *
 * Why this exists: the AI analyzer has no knowledge of Meta's special_ad_categories
 * requirements. It might label a real-estate brokerage "Property Services" —
 * which would miss the HOUSING declaration and get the account dinged.
 * Forcing normalization through our 28-item list guarantees every downstream
 * decision (benchmarks, special categories, business model) stays valid.
 *
 * Uses the fast-tier model (Sonnet 4.6) — single-shot classification from
 * a fixed 28-item list doesn't need Opus.
 */

import { generateTextWithFallback } from "../core";
import { INDUSTRIES } from "@/playbooks/industriesMeta";
import { parseJsonFromResponse } from "@/lib/utils/jsonParser";

const SYSTEM_PROMPT = `You are an industry classifier for a Meta/Facebook ad platform.

Given a description of a business, pick the single closest match from this canonical list of 28 industries. If no option is a confident match, return null — do NOT force a weak match.

Canonical industries (use the exact label):
${INDUSTRIES.map((i) => `- ${i.label} (${i.businessModel}${i.metaSpecialCategory ? `, Meta: ${i.metaSpecialCategory}` : ""})`).join("\n")}

Rules:
1. Pick by what the business actually SELLS and HOW, not surface keywords. A yoga studio is "Fitness Studios & Gyms" (local service), not "Fitness & Sports Equipment" (product). A supplement brand is "Health & Wellness" (restricted supplements), not "Food & Beverage".
2. When in doubt between a product and service split (e.g. Fitness Equipment vs Studios, Health Products vs Services), pick by whether the business primarily sells a physical item shipped to homes (product) or in-person sessions/appointments (service).
3. Return null confidence for ambiguous cases — we'd rather ask the user than mis-declare their Meta compliance category.
4. For regulated categories (Real Estate, Political, Employment, Gambling, Dating, Crypto), only pick them if the business is PRIMARILY in that vertical. A law firm that handles some real estate closings is "Legal Services", not "Real Estate".

Output ONLY valid JSON in this shape:
{
  "label": "<exact label from list above, or null>",
  "confidence": "high" | "medium" | "low",
  "reasoning": "<1 sentence why you picked this, or why you picked null>"
}`;

/**
 * Classify a business into one of the 28 canonical industries.
 *
 * @param {Object} ctx - classification context
 * @param {string} [ctx.businessName] - business name
 * @param {string} [ctx.businessDescription] - business description
 * @param {string} [ctx.industryHint] - free-text industry from AI analyzer
 * @param {string} [ctx.targetAudience] - target audience description
 * @param {string} [ctx.contentSample] - short sample of scraped content (≤ 2KB)
 * @returns {Promise<{ label: string|null, confidence: "high"|"medium"|"low", reasoning: string }>}
 */
export async function classifyIndustry(ctx = {}) {
  const userMessage = [
    ctx.businessName ? `Business: ${ctx.businessName}` : null,
    ctx.industryHint ? `Industry hint (AI rough guess): ${ctx.industryHint}` : null,
    ctx.businessDescription ? `Description: ${ctx.businessDescription}` : null,
    ctx.targetAudience ? `Target audience: ${ctx.targetAudience}` : null,
    ctx.contentSample ? `\nSample content:\n${ctx.contentSample.slice(0, 2000)}` : null,
  ].filter(Boolean).join("\n");

  if (!userMessage) {
    return { label: null, confidence: "low", reasoning: "No business context provided." };
  }

  try {
    const { text } = await generateTextWithFallback("fast", {
      system: SYSTEM_PROMPT,
      prompt: userMessage,
      maxTokens: 256,
    });

    const parsed = parseJsonFromResponse(text, "Industry classifier");
    const label = parsed?.label || null;
    // Validate: label must be an exact match in our canonical list.
    const isValid = label && INDUSTRIES.some((i) => i.label === label);
    return {
      label: isValid ? label : null,
      confidence: parsed?.confidence || "low",
      reasoning: parsed?.reasoning || "",
    };
  } catch (error) {
    console.error("[classifyIndustry] failed:", error.message);
    return { label: null, confidence: "low", reasoning: "Classifier call failed." };
  }
}
