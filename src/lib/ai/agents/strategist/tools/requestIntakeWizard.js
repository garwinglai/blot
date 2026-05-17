/**
 * request_intake_wizard — surface a multi-question wizard when the LLM
 * wants to ask 2+ independent HARD gaps in one turn.
 *
 * Use over request_intake_card when:
 *   - 2 or more gaps need filling AND the user can plausibly answer
 *     several in one sitting (e.g. product + economics, or geo +
 *     customer_list when both are missing).
 *   - The gaps are INDEPENDENT — answering one doesn't change the right
 *     answer for the next. (Don't bundle product_id with product_pricing
 *     in a wizard — pricing depends on which product. Ask them in sequence
 *     via single cards instead.)
 *
 * For ONE gap, use request_intake_card instead (lighter UX, no wizard chrome).
 *
 * The wizard renders each step using the same intake card components as
 * single-card surfacing, in embedded mode. Submit posts all answers in
 * one batch to /api/strategist/intake-submit-wizard, which processes
 * each card payload server-side and emits a combined trigger message.
 */

import { tool } from "ai";
import { z } from "zod";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";

// Card types supported in the wizard. Must match the keys in
// CARD_COMPONENTS inside StrategistWizardCard.jsx. Excludes legacy aliases.
const WIZARD_SUPPORTED_CARD_TYPES = [
  "product_pick",
  "product_pricing",
  "budget_schedule",
  "meta_pixel",
  "geo",
  "customer_list",
  "sub_niche",
  "catalog",
];

const SUB_NICHE_INDUSTRIES = [
  "Automotive Services",
  "Legal Services",
  "Finance & Insurance",
  "Real Estate",
  "Mobile Apps & Games",
  "Nonprofit & Charity",
];

const CARD_DESCRIPTOR_DESC =
  "One card to include in the wizard. Same fields as request_intake_card " +
  "(card_type, optional product_id, reason — the per-card subtitle the user " +
  "sees). The wizard renders these in the order provided.";

const WIZARD_TOOL_DESCRIPTION =
  "Surface a multi-question WIZARD when 2+ independent HARD gaps need filling " +
  "in one turn. The user navigates between questions with Next / Back and " +
  "submits all answers at the end with one click.\n\n" +
  "USE THIS instead of request_intake_card when:\n" +
  "  - 2+ HARD gaps remain AND the user can plausibly answer them in sequence " +
  "without waiting on Blot to compute between answers (e.g. geo + " +
  "customer_list, or geo + customer_list + budget_schedule).\n" +
  "  - The gaps are INDEPENDENT — answering one doesn't change the right " +
  "answer for the next.\n\n" +
  "DO NOT use the wizard for these combos (dependencies → ask sequentially " +
  "with single cards):\n" +
  "  - product_pick + product_pricing: pricing depends on which product is " +
  "picked. Ask product_pick first, get the pick, THEN ask product_pricing " +
  "in a follow-up turn with the right product_id.\n" +
  "  - Any single-gap turn: use request_intake_card instead.\n\n" +
  "GAP ORDER inside the wizard array should match the priority order in " +
  "[GAPS] (product → economics → geo → customer_list → pixel → budget → schedule). " +
  "The user sees them in that order; each becomes Step 1, Step 2, etc.\n\n" +
  "The wizard's chat_reasoning is the strategist framing the user sees ABOVE " +
  "the wizard — one combined explanation for why these questions are being " +
  "asked together, not one per card. Reference the bundle, not each item " +
  "(e.g. \"A few quick inputs and I can size this — where to target, audience " +
  "role, and your budget.\").";

export function createIntakeWizardTools(ctx) {
  return {
    request_intake_wizard: tool({
      description: WIZARD_TOOL_DESCRIPTION,
      inputSchema: z.object({
        cards: z
          .array(
            z.object({
              card_type: z.enum(WIZARD_SUPPORTED_CARD_TYPES).describe(
                "Which card this step renders. Same gap → card_type mapping " +
                "as request_intake_card."
              ),
              product_id: z.string().min(1).optional().describe(
                "Product DB UUID. Required for product_pricing and " +
                "budget_schedule steps."
              ),
              reason: z.string().min(8).max(200).describe(
                "Per-card subtitle: ONE short sentence the user sees on " +
                "this specific step. Plain language, no jargon. Different " +
                "for each step. Different from chat_reasoning below " +
                "(which frames the whole bundle in chat above the wizard)."
              ),
            })
          )
          .min(2)
          .max(6)
          .describe(CARD_DESCRIPTOR_DESC),
        chat_reasoning: z.string().min(40).describe(
          "Plain-English chat that streams above the wizard. ONE combined " +
          "framing for why these questions are bundled — not one per card. " +
          "The wizard's per-step subtitles handle the per-card 'why'. " +
          "Voice rules: first person, founder-facing, no AI-assistant filler " +
          "('Let me...', 'I'll review...'), no em-dashes, no semicolons. " +
          "Example shape (do NOT copy): \"A few quick inputs and I can size " +
          "this campaign — where to target, your audience role, and your " +
          "budget. Whatever the math wants, I'll size against your actual " +
          "numbers, not industry priors.\""
        ),
      }),
      execute: async ({ cards, chat_reasoning }) => {
        // Reject sub_niche steps when industry has no SAC requirement —
        // same guard as request_intake_card. Apply per-step so the rest of
        // the wizard isn't blocked by one bad card.
        const industryLabel = ctx?.contextSnapshot?.business?.industry || null;
        const industry = industryLabel ? getIndustryByLabel(industryLabel) : null;
        const subNicheNotApplicable = cards.some((c) => c.card_type === "sub_niche") && !industry?.subNiche;
        if (subNicheNotApplicable) {
          console.warn("[strategist:request_intake_wizard] rejected sub_niche step", {
            industry_label: industryLabel,
            reason: "industry has no subNiche definition (Meta SAC does not apply)",
          });
          return JSON.stringify({
            ok: false,
            error: "sub_niche_not_applicable",
            message:
              `sub_niche is for Meta Special Ad Category compliance only ` +
              `and does not apply to "${industryLabel || "unknown"}". It is required ` +
              `only for: ${SUB_NICHE_INDUSTRIES.join(", ")}. Drop the sub_niche step ` +
              `and call this tool again with the remaining cards.`,
          });
        }

        // Deduplicate card_types so the wizard doesn't render the same
        // question twice — the LLM has occasionally repeated entries
        // when reading [GAPS] sloppily. Server collapses defensively.
        const seen = new Set();
        const uniqueCards = [];
        for (const c of cards) {
          if (seen.has(c.card_type)) continue;
          seen.add(c.card_type);
          uniqueCards.push({
            card_type: c.card_type,
            product_id: c.product_id || null,
            reason: c.reason,
          });
        }

        if (uniqueCards.length < 2) {
          // If dedup collapsed to 1, the LLM should have used
          // request_intake_card. Return an error so it can retry with the
          // right tool. (Allowing a 1-card wizard would silently produce
          // wizard chrome for a single question.)
          return JSON.stringify({
            ok: false,
            error: "wizard_requires_multiple_cards",
            message:
              "After deduplication, only one unique card remained. Use " +
              "request_intake_card instead for single-gap turns.",
          });
        }

        return JSON.stringify({
          ok: true,
          surfaced: true,
          intake_wizard_request: {
            cards: uniqueCards,
          },
          chat_reasoning,
        });
      },
    }),
  };
}
