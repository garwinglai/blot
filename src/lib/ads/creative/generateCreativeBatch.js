/**
 * Phase 2: Generate creative batch (hooks, headlines, copy, CTAs) via generateObject.
 * Uses campaign draft + brand kit context to produce structured creatives.
 */

import { generateObjectWithFallback } from "@/lib/ai";
import { formatBrandContext } from "@/lib/brand";
import { creativeBatchOutputSchema } from "./creativeBatchSchema";
import { ANGLE_TYPES } from "@/lib/ads/pipeline/angles/angleTypes";

const ANGLE_DESC = Object.entries(ANGLE_TYPES)
  .map(([k, v]) => `- ${k}: ${v.name} — ${v.example}`)
  .join("\n");

/**
 * Build the prompt for creative generation.
 * @param {Object} draft - Campaign draft { objective, campaign_name, ad_sets, budget_total_cents }
 * @param {Object|null} brandKit - BrandKit from buildBrandKit
 * @returns {string}
 */
function buildCreativePrompt(draft, brandKit) {
  const brandContext = brandKit ? formatBrandContext(brandKit) : "No brand kit available.";
  const objective = draft.objective || "OUTCOME_LEADS";
  const campaignName = draft.campaign_name || "Campaign";
  const adSetNames = (draft.ad_sets || []).map((as) => as.name).join(", ");
  const budgetDay = draft.budget_total_cents ? `$${(draft.budget_total_cents / 100).toFixed(0)}/day` : "TBD";

  return `Generate a creative batch for a Meta ad campaign.

## Campaign context
- Objective: ${objective}
- Campaign name: ${campaignName}
- Ad sets: ${adSetNames || "Broad"}
- Budget: ${budgetDay}

## Brand kit
${brandContext}

## Creative angles (choose ONE that fits best)
${ANGLE_DESC}

## Your task
1. Pick the best angle_id from the list above for this campaign.
2. Optionally infer a brief persona_inferred (e.g. "busy professionals seeking convenience").
3. Generate 2–6 hooks (attention-grabbing opening lines, Meta primary text max 125 chars).
4. Generate 2–6 headlines (Meta headline max 40 chars each).
5. Generate 1–4 primary_text options (full ad body, brand-aligned).
6. Generate 1–5 CTAs (e.g. "Shop Now", "Learn More", "Get Offer").
7. Add creative_direction_notes if useful for visual execution.
8. Set brand_tone_score 0–1 for how well the copy matches the brand voice.

Keep copy punchy, on-brand, and Meta-compliant. Avoid generic phrases.`;
}

/**
 * Generate a creative batch using generateObject.
 * @param {Object} params
 * @param {Object} params.draft - Campaign draft from DB
 * @param {Object|null} params.brandKit - BrandKit from buildBrandKit
 * @returns {Promise<Object>}
 */
export async function generateCreativeBatch({ draft, brandKit }) {
  const prompt = buildCreativePrompt(draft, brandKit);

  const { object } = await generateObjectWithFallback("chat", {
    schema: creativeBatchOutputSchema,
    prompt,
    maxOutputTokens: 4096,
  });

  return object;
}
