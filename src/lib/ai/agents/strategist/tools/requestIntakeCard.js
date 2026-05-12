/**
 * request_intake_card — strategist surfaces a structured intake card for a
 * HARD gap. Reuses Path A's intake card components via plum-styled wrappers
 * (StrategistCards/*), so users get the familiar form UX without the fixed
 * 8-step wizard.
 *
 * Card type → gap mapping:
 *   product_pick     → product_id missing
 *   product_pricing  → aov_cents OR margin_pct missing on chosen product
 *   budget_schedule  → budget OR schedule missing
 *   meta_pixel       → pixel_id missing (multi-pixel account)
 *   geo              → user expressed regional intent OR you want to confirm scope
 *   customer_list    → cohort signals available + retention archetype eligible
 *   sub_niche        → industry has subNiche definition (Finance/Legal/etc) and choice missing
 *   catalog          → decision_context.recommendation.upgrade_paths includes the
 *                      catalog upgrade AND user is on Shopify; SOFT (not HARD)
 *
 * The tool returns metadata that runStrategist threads into the assistant
 * message's `metadata.intake_card_request`. ChatMessage renders the matching
 * wrapper.
 */

import { tool } from "ai";
import { z } from "zod";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";

// `budget` and `schedule` are legacy aliases — kept for in-flight
// conversations; new flow always emits `budget_schedule` (the merged card).
// ChatMessage routes all three to StrategistBudgetScheduleCard.
const SUPPORTED_CARD_TYPES = [
  "product_pick",
  "product_pricing",
  "budget_schedule",
  "budget",     // legacy alias
  "schedule",   // legacy alias
  "meta_pixel",
  "geo",
  "customer_list",
  "sub_niche",
  "catalog",    // SOFT upgrade card — only when decision_context surfaces ASC as upgrade path
];

// Industries Meta classifies under Special Ad Category (SAC) — these are the
// ONLY industries where sub_niche applies. Any other industry must NOT trigger
// the sub_niche card. The exact list lives in playbooks/industriesMeta.js
// (industries with subNiche.options); duplicated here as a label list for
// human-readable tool docs + a cheap pre-check before the deeper lookup.
const SUB_NICHE_INDUSTRIES = [
  "Automotive Services",
  "Legal Services",
  "Finance & Insurance",
  "Real Estate",
  "Mobile Apps & Games",
  "Nonprofit & Charity",
];

export function createIntakeCardTools(ctx) {
  return {
    request_intake_card: tool({
      description: "Surface a structured intake card when a HARD gap needs filling. " +
        "Use INSTEAD of ask_user for these gap types: product_pick, product_pricing " +
        "(price + margin for chosen product), budget_schedule, meta_pixel, geo, " +
        "customer_list, sub_niche.\n\n" +
        "STRICT GATING — call ONLY when the deterministic gap classifier reports " +
        "the field as HARD in [Phase context]. If hard_gaps is empty and you're in " +
        "plan_review, do NOT surface any card — propose the plan instead.\n\n" +
        "sub_niche is for Meta Special Ad Category (SAC) compliance ONLY. It " +
        "applies to these industries: " + SUB_NICHE_INDUSTRIES.join(", ") + ". " +
        "Do NOT use sub_niche for audience targeting, customer segmentation, or " +
        "creative angle focus — those are creative/targeting decisions, not " +
        "compliance gates. The server will reject sub_niche calls for any other " +
        "industry.\n\n" +
        "Pass `product_id` when the card is product-scoped (product_pricing, " +
        "budget_schedule). The card saves to the right DB tables AND working_draft, " +
        "then triggers your next turn.",
      inputSchema: z.object({
        card_type: z.enum(SUPPORTED_CARD_TYPES).describe(
          "Which card to render. See header docstring for gap → card mapping."
        ),
        product_id: z.string().min(1).optional().describe(
          "Product DB UUID from context_snapshot.business.products. Required " +
          "for product_pricing + budget (the card prefills from product math)."
        ),
        reason: z.string().min(8).max(200).describe(
          "One short sentence the user sees AS THE CARD SUBTITLE: why we need this. " +
          "Plain language, no jargon. Different from chat_reasoning below — this " +
          "is the in-card label, that is your full strategist response."
        ),
        chat_reasoning: z.string().min(40).max(2500).describe(
          "REQUIRED. Plain-English explanation streamed as chat above the card. " +
          "DO NOT also write this in your text response — the tool emits it for " +
          "you. Duplicate creates the 'Blot responded twice' bug.\n\n" +
          "═══════ FOR card_type = budget_schedule (READ CAREFULLY) ═══════\n\n" +
          "MUST USE THE EXACT NUMBERS FROM THE [Budget recommendation] BLOCK in " +
          "the system prompt. Do not compute, do not round, do not substitute. " +
          "The four core numbers:\n" +
          "  - recommended_daily_cents → 'Recommended **$X/day**'\n" +
          "  - break_even_cpa_cents    → 'Your break-even is **$Y**'\n" +
          "  - target_cpa_cents        → 'I'd target **$T** per customer (70% of break-even)'\n" +
          "  - projected_cpa_cents     → 'At a projected **$P** per customer'\n\n" +
          "Plus when [Funnel estimator] block exists, cite ALL THREE metric ranges " +
          "verbatim with their source publishers:\n" +
          "  - cpm_cents.low / .high + sources\n" +
          "  - ctr_pct.low / .high + sources\n" +
          "  - cvr_pct.low / .high + sources\n" +
          "  - projected_cpa_range_cents.low / .high\n\n" +
          "FORMAT — 5-BEAT STRATEGIST STORY (the user's first question is 'why this " +
          "number?' — show your homework):\n\n" +
          "  Beat 1: ONE sentence. 'Recommended **$X/day for 7 days** to test [product].'\n\n" +
          "  Beat 2: Their economics. 'Your break-even is $Y. That comes from your $AOV " +
          "at MARGIN% margin. Above $Y per customer, every sale loses money. To leave " +
          "room for profit, I'd target $T per customer (70% of break-even).'\n\n" +
          "  Beat 3: The research findings (3-5 short bullet-style lines naming each " +
          "metric range + source). 'Here's what I pulled for your industry: cost per " +
          "thousand views runs $A-$B (per *WordStream 2025*); click rate runs C%-D% " +
          "(per *Triple Whale 2025*); checkout rate runs E%-F% (per *Shopify 2025*). " +
          "Multiplied through, your projected cost per customer falls in a $LOW-$HIGH " +
          "range.'\n\n" +
          "  Beat 4: WHY the high end. 'I sized against the high end ($P) of that " +
          "range. If I sized at the middle and the auction came in expensive, the " +
          "budget would underdeliver and the campaign would stall in learning. " +
          "Sizing at the high end means if the auction is cheaper, you exit learning " +
          "faster with budget left over.'\n\n" +
          "  Beat 5: The budget math + angle. 'Meta needs 50 paying customers in 7 " +
          "days to learn. At $P at the high end, that's $P × 50 ÷ 7 = $X/day. [Kill " +
          "rule timing OR profitability flag if applicable].'\n\n" +
          "If [Funnel estimator] block is missing (calibrated past data, or relevance " +
          "match fired): replace Beat 3 with what those layers found instead — past " +
          "ad sets matched, sample size, segment. Same principle: show what produced " +
          "the projection.\n\n" +
          "If profitable=false in the [Budget recommendation] block, you STILL call " +
          "this tool — the card surfaces as usual. But your chat_reasoning MUST open " +
          "with a one-line profitability flag (concrete loss-per-sale), continue with " +
          "Beats 1-5 as normal, and END with three levers (raise AOV / raise margin / " +
          "pick a different product) as considerations followed by 'Want to push " +
          "through and size the budget anyway, or fix one of these first?'. The user " +
          "decides. See PROFITABILITY BLOCK in phase context for the exact pattern.\n\n" +
          "═══════ FOR non-budget cards ═══════\n\n" +
          "Match the Output format STRUCTURE rules — do NOT write a paragraph " +
          "wall:\n" +
          "- Short opener sentence stating what the card collects + why it " +
          "moves the plan forward.\n" +
          "- When there are 3+ options, trade-offs, or sub-points, use bullets.\n" +
          "- **Bold the key numbers + names** (product names, prices, geos).\n" +
          "- Multi-section content (2+ distinct topics): use **bold sub-heads** " +
          "like **The call** / **Why now**. Never use # / ## / ### headers.\n" +
          "- Cap paragraphs at 3 sentences. Don't mix prose and bullets in " +
          "the same passage.\n\n" +
          "Examples by card type:\n" +
          "- product_pick: opener naming the gap, then bullets for any cohort/" +
          "margin/inventory signal that should bias the user's choice.\n" +
          "- product_pricing: opener stating which fields the card collects " +
          "(price, AOV, margin, type), then bullet what each unlocks.\n" +
          "- geo: opener naming the call (e.g. 'Local-radius, 25mi from your " +
          "shop'), then bullets for the trade-offs of the geo options.\n" +
          "- meta_pixel: short opener naming the pixel choice + why it matters " +
          "for optimization.\n\n" +
          "The 5-beat format above is budget_schedule only — non-budget cards " +
          "are lighter, but still structured."
        ),
      }),
      execute: async ({ card_type, product_id, reason, chat_reasoning }) => {
        // Server-side guard for sub_niche misuse. The LLM has hallucinated
        // sub_niche for "audience focus" / "customer segmentation" — neither
        // is what sub_niche is for. Reject when the user's industry doesn't
        // have a Special Ad Category gate. Returning an error here lets the
        // model recover on the next step (it sees the rejection and either
        // proposes the plan or picks a different action) instead of rendering
        // a confusing compliance card the user can't legitimately answer.
        if (card_type === "sub_niche") {
          const industryLabel = ctx?.contextSnapshot?.business?.industry || null;
          const industry = getIndustryByLabel(industryLabel);
          if (!industry?.subNiche) {
            console.warn("[strategist:request_intake_card] rejected sub_niche", {
              industry_label: industryLabel,
              has_industry_record: !!industry,
              reason: "industry has no subNiche definition (Meta SAC does not apply)",
            });
            return JSON.stringify({
              ok: false,
              error: "sub_niche_not_applicable",
              message: `sub_niche is for Meta Special Ad Category compliance only ` +
                `and does not apply to "${industryLabel || "unknown"}". It is required ` +
                `only for: ${SUB_NICHE_INDUSTRIES.join(", ")}. Do not use sub_niche ` +
                `for audience targeting, customer segmentation, or creative angles. ` +
                `If hard_gaps is empty in plan_review, propose the plan instead.`,
            });
          }
        }

        const payload = { card_type, product_id: product_id || null, reason };
        // Reasoning is returned in the result (NOT emitted here). runStrategist
        // picks it up from `parsed.chat_reasoning`, emits the chunk, and
        // appends to fullContent so the persisted message has the text.
        // Routing through the runner keeps SSE + persistence in lockstep.
        // The card itself rides on the assistant message's intake_card_request
        // metadata field — no separate SSE event needed.
        return JSON.stringify({
          ok: true, surfaced: true,
          intake_card_request: payload,
          chat_reasoning,
        });
      },
    }),
  };
}
