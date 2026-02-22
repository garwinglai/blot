/**
 * Phase 2/4: Generate creative batch (hooks, headlines, copy, CTAs) via generateObject.
 * When CreativePlan is provided (Phase 4), uses strict pattern-only prompt + Ogilvy/Hormozi.
 */

import { generateObjectWithFallback } from "@/lib/ai";
import { formatBrandContext } from "@/lib/brand";
import { creativeBatchOutputSchema } from "./creativeBatchSchema";
import { ANGLE_TYPES } from "@/lib/ads/pipeline/angles/angleTypes";
import { getBudgetTier } from "@/lib/ads/business/tiers";
import { getPromptConstraintsForTier } from "@/lib/ads/constraints";
import { OGILVY_HORMOZI_COMBINED_PROMPT } from "../../../../playbooks/hormoziCreativeConstraints";
import {
  inferAwarenessFromObjective,
  getHookGuidanceForAwareness,
  CTA_FRAMEWORK,
  AWARENESS_LEVELS,
  CREATIVE_ARCHETYPES,
} from "../../../../playbooks/creativePlaybooks";
import {
  PLACEMENT_BY_ELEMENT,
  getMetaCTAsForObjective,
  META_CTA_DISPLAY,
} from "../../../../playbooks/creativePlacementPlaybook";

const ANGLE_DESC = Object.entries(ANGLE_TYPES)
  .map(([k, v]) => `- ${k}: ${v.name} — ${v.example}`)
  .join("\n");

/**
 * Build prompt when CreativePlan is provided (Phase 4 — strict pattern-only).
 */
function buildPlanDrivenPrompt(draft, brandKit, plan) {
  const brandContext = brandKit ? formatBrandContext(brandKit) : "No brand kit available.";
  const campaignName = draft.campaign_name || "Campaign";
  const adSetNames = (draft.ad_sets || []).map((as) => as.name).join(", ");
  const budgetDay = draft.budget_total_cents ? `$${(draft.budget_total_cents / 100).toFixed(0)}/day` : "TBD";

  const hookPatternsList = plan.hook_patterns.map((p) => `- ${p}`).join("\n");
  const headlineFormulasList = plan.headline_formulas.map((f) => `- ${f}`).join("\n");
  const metaCTAs = plan.ctas || getMetaCTAsForObjective(plan.objective);
  const ctaList = metaCTAs.map((t) => META_CTA_DISPLAY[t] || t).join(", ");
  const { hooks, headlines, ctas } = plan.mix;

  const placementBlock = `
## PLACEMENT (deterministic — follow exactly)
- Primary text: Meta ad display ONLY (message field). Never on image.
- Hooks: Opening of primary text. Short hooks (≤7 words) can also go on image for scroll-stopping.
- Headlines: Meta ad display (link_data.name) + optionally on image (≤40 chars).
- CTA: Meta button ONLY. Use types: ${metaCTAs.slice(0, 5).join(", ")}. Never on image.
`;

  return `Generate a creative batch for a Meta ad campaign. FOLLOW THE PLAN STRICTLY.
${placementBlock}

## Campaign context
- Objective: ${plan.objective}
- Campaign name: ${campaignName}
- Ad sets: ${adSetNames || "Broad audience"}
- Budget: ${budgetDay}

## Brand kit
${brandContext}

## CREATIVE PLAN (MUST FOLLOW)
- Angle: ${plan.angle_name} (angle_id: "${plan.angle_id}")
- Awareness level: ${plan.awareness_level}
${OGILVY_HORMOZI_COMBINED_PROMPT}

## Hook patterns (use these — generate ${hooks} hooks, max 125 chars each)
${hookPatternsList}

## Headline formulas (use these — generate ${headlines} headlines, max 40 chars each)
${headlineFormulasList}

## CTA (Meta button types only — ${ctaList})
Generate ${ctas} CTAs. Use exactly these Meta button types — no custom CTA on image.

## Your task
1. Set angle_id to "${plan.angle_id}" and awareness_level to "${plan.awareness_level}".
2. Choose 1–3 creative_types from: ${Object.keys(CREATIVE_ARCHETYPES).join(", ")}.
3. Generate exactly ${hooks} hooks — follow the hook patterns above.
4. Generate exactly ${headlines} headlines — follow the headline formulas above.
5. Generate 1–4 primary_text options (full ad body, brand-aligned).
6. Generate exactly ${ctas} CTAs — use or adapt from the CTA bank.
7. Add creative_direction_notes if useful for visual execution.
8. Set brand_tone_score 0–1 for how well the copy matches the brand voice.

Keep copy punchy, on-brand, and Meta-compliant. Avoid generic phrases.`;
}

/**
 * Build the prompt when no CreativePlan (fallback — AI chooses angle).
 */
function buildCreativePrompt(draft, brandKit) {
  const brandContext = brandKit ? formatBrandContext(brandKit) : "No brand kit available.";
  const objective = draft.objective || "OUTCOME_LEADS";
  const campaignName = draft.campaign_name || "Campaign";
  const adSetNames = (draft.ad_sets || []).map((as) => as.name).join(", ");
  const budgetDay = draft.budget_total_cents ? `$${(draft.budget_total_cents / 100).toFixed(0)}/day` : "TBD";

  const budgetTier = getBudgetTier(draft.budget_total_cents || 0);
  const tierConstraints = getPromptConstraintsForTier(budgetTier);
  const awarenessLevel = inferAwarenessFromObjective(objective);
  const hookGuidance = getHookGuidanceForAwareness(awarenessLevel);
  const ctaFramework = Object.entries(CTA_FRAMEWORK)
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");

  const placementBlock = `
## PLACEMENT (follow exactly)
- Primary text: Meta ad display ONLY. Never on image.
- Hooks: Opening of primary text. Short hooks (≤7 words) can go on image.
- Headlines: Meta ad display + optionally on image (≤40 chars).
- CTA: Meta button ONLY. Never on image.
`;

  return `Generate a creative batch for a Meta ad campaign.
${placementBlock}

## Campaign context
- Objective: ${objective}
- Campaign name: ${campaignName}
- Ad sets: ${adSetNames || "Broad audience"}
- Budget: ${budgetDay}
${tierConstraints ? `- ${tierConstraints}` : ""}

## Brand kit
${brandContext}

## Creative angles (choose ONE that fits best)
${ANGLE_DESC}
${OGILVY_HORMOZI_COMBINED_PROMPT}

## Awareness & hooks (Phase C)
Audience awareness: ${hookGuidance}
Set awareness_level to "${awarenessLevel}".
Choose 1–3 creative_types from: ${Object.keys(CREATIVE_ARCHETYPES).join(", ")}.

## 5-part CTA framework (apply when possible)
${ctaFramework}

## Your task
1. Pick the best angle_id from the list above for this campaign.
2. Set awareness_level and creative_types based on objective and context.
3. Optionally infer persona_inferred (e.g. "busy professionals seeking convenience").
4. Generate 2–6 hooks (attention-grabbing, Meta primary text max 125 chars) — match awareness.
5. Generate 2–6 headlines (Meta headline max 40 chars each).
6. Generate 1–4 primary_text options (full ad body, brand-aligned).
7. Generate 1–5 CTAs — apply 5-part framework when it fits.
8. Add creative_direction_notes if useful for visual execution.
9. Set brand_tone_score 0–1 for how well the copy matches the brand voice.

Keep copy punchy, on-brand, and Meta-compliant. Avoid generic phrases.`;
}

/**
 * Generate a creative batch using generateObject.
 * @param {Object} params
 * @param {Object} params.draft - Campaign draft from DB
 * @param {Object|null} params.brandKit - BrandKit from buildBrandKit
 * @param {import("./creativePlanFromPlaybook").CreativePlan|null} [params.creativePlan] - When provided, uses strict pattern-only prompt
 * @returns {Promise<Object>}
 */
export async function generateCreativeBatch({ draft, brandKit, creativePlan }) {
  const prompt = creativePlan
    ? buildPlanDrivenPrompt(draft, brandKit, creativePlan)
    : buildCreativePrompt(draft, brandKit);

  const { object } = await generateObjectWithFallback("chat", {
    schema: creativeBatchOutputSchema,
    prompt,
    maxOutputTokens: 4096,
  });

  return object;
}
