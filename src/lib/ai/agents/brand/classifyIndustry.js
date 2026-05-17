/**
 * Industry classifier — maps free-text AI industry output to one of Blot's
 * 28 curated industry labels (playbooks/industriesMeta.js).
 *
 * Two-stage:
 *   1. If the upstream brand analyzer already produced one of the 28 canonical
 *      labels (verbatim or via simple fuzzy match), trust it. Skip the AI call.
 *   2. Only invoke the LLM when stage 1 fails. Bias toward picking a label —
 *      the verify-checkbox UX in onboarding gates user confirmation, so
 *      over-returning null leaves the field empty and pushes work onto the user.
 *
 * Why this exists: Meta's special_ad_categories routing depends on the
 * industry being one of our 28 labels. A free-text "Property Services" would
 * miss the HOUSING declaration and get the account dinged. Forcing
 * normalization through the canonical list keeps every downstream decision
 * (benchmarks, special categories, business model) valid.
 *
 * Uses the fast-tier model (Sonnet 4.6) — single-shot classification from
 * a fixed 28-item list doesn't need Opus.
 */

import { generateTextWithFallback } from "../../../core";
import { INDUSTRIES } from "@/playbooks/industriesMeta";
import { parseJsonFromResponse } from "@/lib/utils/jsonParser";

const SYSTEM_PROMPT = `You are an industry classifier for a Meta/Facebook ad platform.

Given a description of a business, pick the single closest match from this canonical list of 28 industries. Bias toward picking — only return null when the business genuinely doesn't fit ANY category. The user will confirm your pick, so a reasonable best-guess is more useful than null.

Canonical industries (use the exact label):
${INDUSTRIES.map((i) => `- ${i.label} (${i.businessModel}${i.metaSpecialCategory ? `, Meta: ${i.metaSpecialCategory}` : ""})`).join("\n")}

Rules:
1. Pick by what the business actually SELLS and HOW, not surface keywords. A yoga studio is "Fitness Studios & Gyms" (local service), not "Fitness & Sports Equipment" (product). A supplement brand is "Health & Wellness" (restricted supplements), not "Food & Beverage".
2. When in doubt between a product and service split (e.g. Fitness Equipment vs Studios, Health Products vs Services), pick by whether the business primarily sells a physical item shipped to homes (product) or in-person sessions/appointments (service).
3. For regulated categories (Real Estate, Political, Employment, Gambling, Dating, Crypto), only pick them if the business is PRIMARILY in that vertical. A law firm that handles some real estate closings is "Legal Services", not "Real Estate".
4. Only return null if the business is truly unrecognizable (e.g. an empty page, lorem ipsum, or a category we genuinely don't cover). When uncertain between two candidates, pick the one that best fits "what does this business sell" and mark confidence as "medium".

Output ONLY valid JSON in this shape:
{
  "label": "<exact label from list above, or null>",
  "confidence": "high" | "medium" | "low",
  "reasoning": "<1 sentence why you picked this, or why you picked null>"
}`;

const CANONICAL_LABELS = INDUSTRIES.map((i) => i.label);

// Normalize for fuzzy comparison: lowercase, strip "&" / "and", collapse
// whitespace and punctuation. Catches drift like "Fashion and Apparel" vs
// "Fashion & Apparel" or trailing whitespace.
function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const NORMALIZED_LABELS = CANONICAL_LABELS.map((label) => ({ label, key: normalize(label) }));

/**
 * Try to match a candidate string against a canonical label, exact first
 * then fuzzy. Returns the canonical label or null.
 */
function matchCanonicalLabel(candidate) {
  if (!candidate) return null;
  const trimmed = String(candidate).trim();
  if (!trimmed) return null;
  // Exact match shortcut.
  if (CANONICAL_LABELS.includes(trimmed)) return trimmed;
  // Fuzzy match on normalized keys.
  const key = normalize(trimmed);
  if (!key) return null;
  const hit = NORMALIZED_LABELS.find((entry) => entry.key === key);
  return hit?.label || null;
}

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
  // Stage 1: trust the upstream analyzer when it already produced a canonical
  // (or fuzzy-matchable) label. Skipping the LLM call here is the single most
  // impactful fix — the analyzer's pick was already constrained to our list,
  // so re-asking just adds a chance to lose it.
  const trustedLabel = matchCanonicalLabel(ctx.industryHint);
  if (trustedLabel) {
    console.log(`[classifyIndustry] trusting analyzer pick: "${ctx.industryHint}" → "${trustedLabel}"`);
    return {
      label: trustedLabel,
      confidence: "high",
      reasoning: "Upstream brand analyzer already returned a canonical industry label.",
    };
  }

  const userMessage = [
    ctx.businessName ? `Business: ${ctx.businessName}` : null,
    ctx.industryHint ? `Industry hint (AI rough guess): ${ctx.industryHint}` : null,
    ctx.businessDescription ? `Description: ${ctx.businessDescription}` : null,
    ctx.targetAudience ? `Target audience: ${ctx.targetAudience}` : null,
    ctx.contentSample ? `\nSample content:\n${ctx.contentSample.slice(0, 2000)}` : null,
  ].filter(Boolean).join("\n");

  if (!userMessage) {
    console.log("[classifyIndustry] no context provided, returning null");
    return { label: null, confidence: "low", reasoning: "No business context provided." };
  }

  try {
    const { text } = await generateTextWithFallback("fast", {
      system: SYSTEM_PROMPT,
      prompt: userMessage,
      maxTokens: 512,
    });

    const parsed = parseJsonFromResponse(text, "Industry classifier");
    const rawLabel = parsed?.label || null;
    // Match exact first, then fuzzy — handles AI drift like "Fashion and Apparel"
    // vs the canonical "Fashion & Apparel" without losing the pick.
    const matched = matchCanonicalLabel(rawLabel);
    if (rawLabel && !matched) {
      console.warn(`[classifyIndustry] AI returned non-canonical label: "${rawLabel}" — discarded`);
    } else if (matched) {
      console.log(`[classifyIndustry] AI picked: "${matched}" (${parsed?.confidence || "?"})`);
    } else {
      console.log("[classifyIndustry] AI returned null (no confident match)");
    }
    return {
      label: matched,
      confidence: parsed?.confidence || "low",
      reasoning: parsed?.reasoning || "",
    };
  } catch (error) {
    console.error("[classifyIndustry] failed:", error.message);
    return { label: null, confidence: "low", reasoning: "Classifier call failed." };
  }
}
