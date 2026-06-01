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
import {
  cardForField,
  fieldForCard,
  fieldLabel,
  isFieldFilled,
  nextRequiredField,
} from "@/lib/ai/agents/blot/stateHelpers";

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

// ── chat_reasoning parameter description ─────────────────────────────────
//
// chat_reasoning is now a thin pointer. The real per-card prose mandate
// (sections + bullets + math + learning-phase reasoning + stated-budget
// evaluation for budget_schedule) lives in the system prompt's [NEXT TOPIC]
// block, rendered from a shared module at
// src/lib/ai/agents/blot/intakeConversation/nextTopicBlocks.js. Both the
// runIntakeTurn path (intake-submit gather, plan-start, plan-resume) and the
// runBlot path (free-form chat that lands here via request_intake_card) read
// the same block, so the budget step looks identical regardless of entry.
//
// Thin pointer — defers structure + content to the system prompt's [NEXT
// TOPIC] block (single source of truth across runIntakeTurn + runBlot paths).
// If [NEXT TOPIC] is absent (rare — older context paths), the description
// itself carries a short fallback mandate.
const SHARED_CHAT_REASONING_DESC = [
  "REQUIRED. Plain-English chat that streams above the card.",
  "",
  "The system prompt's [NEXT TOPIC] block tells you what prose to write for this card_type — read it. It carries the per-field data (numbers, sources, options) plus the structural guidance (sections + bullets vs. flowing prose, what to teach, what to hold).",
  "",
  "For budget_schedule specifically: [NEXT TOPIC] mandates sections + bullets (Daily / Benchmarks / The math / Why $X/day) — math is dense and scanning beats reading. Follow that shape. Cite the [Budget recommendation] numbers verbatim; do not invent figures.",
  "",
  "If [NEXT TOPIC] is absent (rare — older context paths), default to a short strategist's lead-in: name the call, give one grounded reason, hand to the card. No more than 2-3 paragraphs. No filler.",
  "",
  "Do NOT also write this text in your text response — the tool emits it. Duplicating creates the 'Blot responded twice' bug.",
].join("\n");

const CHAT_REASONING_DESC = SHARED_CHAT_REASONING_DESC;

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
          "Plain language, no jargon. The reader is a founder, owner, or operator — " +
          "speak to them, not to a teammate inside Blot. Do NOT parrot the gap " +
          "classifier reasons verbatim (they're internal). Do NOT use 'chosen " +
          "product', 'surface pricing card', 'break-even math', 'gate eligibility', " +
          "or any other engineering vocabulary. " +
          "For product_pricing card: describe what the WHOLE card collects (price, " +
          "average order, margin, product type, URL) — not just one field — since " +
          "the card asks for all of them at once. Example: 'Confirm the basics so " +
          "I can size the budget and point ads to the right page.' " +
          "Speak in FIRST PERSON ('I can size'), not third-person 'Blot can size'. " +
          "Different from chat_reasoning below — this is the short in-card label; " +
          "chat_reasoning is the full strategist response in chat."
        ),
        // No upper bound on chat_reasoning. A previous .max(2500) cap rejected
        // legitimate budget-card responses that legitimately needed ~2600 chars
        // to satisfy all the HARD CONSTRAINTS below (4 cited numbers + 3 metric
        // ranges with sources + profitability flag + 3 levers + closing CTA).
        // Zod rejection is silent at the SDK level — the tool-call is marked
        // invalid, execute() never runs, no tool-result fires, and the user
        // gets nothing. Length is governed by the voice rules in this describe()
        // block, not by a hard cap.
        chat_reasoning: z.string().min(40).describe(CHAT_REASONING_DESC),
      }),
      execute: async ({ card_type, product_id, reason, chat_reasoning }) => {
        // Budget is CONVERSATIONAL now — there is no budget card. If the LLM
        // reaches for one (legacy reflex), redirect it to set_budget rather
        // than render a card that no longer exists.
        if (card_type === "budget_schedule" || card_type === "budget" || card_type === "schedule") {
          console.warn("[strategist:request_intake_card] rejected budget_card (conversational now)", { card_type });
          return JSON.stringify({
            ok: false,
            error: "budget_is_conversational",
            message:
              "There is no budget card — budget is gathered in conversation. Give the user your " +
              "recommendation (always, profitable or not, whether or not they named an amount), talk " +
              "the number through, and call set_budget when they agree on a daily (or lifetime) amount.",
          });
        }

        // Server-side guard for already-filled cards. The legacy LLM loop
        // mode: after a user submits a card, the next turn's prompt still
        // shows the just-filled field as "settled" but the LLM occasionally
        // re-surfaces the same card (interpreting an ambiguous user message
        // as "redo budget"). Reject here with a structured pointer to the
        // ACTUAL next required field so the LLM retries with the correct
        // card_type instead of looping.
        //
        // Scope: only fires for card_types backed by REQUIRED schema fields
        // (product_pick → product_id_choice, budget_schedule → budget_intent,
        // customer_list → customer_list_choice, geo → geo_intent, meta_pixel
        // → pixel_id_choice). Optional/soft cards (catalog, sub_niche) and
        // legacy aliases (budget, schedule) skip the guard since they don't
        // map to required fields. product_pricing currently has no isFilled
        // predicate in the schema (its gap classifier reads price/margin
        // off the chosen product, not user_inputs) so it also skips.
        const fieldForThisCard = fieldForCard(card_type);
        if (fieldForThisCard) {
          const inputs = ctx?.workingDraft?.user_inputs || {};
          if (isFieldFilled(fieldForThisCard, inputs)) {
            const nextField = nextRequiredField(ctx?.workingDraft);
            const nextCard = nextField ? cardForField(nextField) : null;
            const nextLabel = nextField ? fieldLabel(nextField) : null;
            console.warn("[strategist:request_intake_card] rejected already_filled", {
              card_type,
              field: fieldForThisCard,
              next_field: nextField,
              next_card: nextCard,
            });
            const filledLabel = fieldLabel(fieldForThisCard);
            const message = nextCard
              ? `${filledLabel} is already filled — do not re-surface that card. ` +
                `Next required: ${nextLabel}. Call request_intake_card with card_type="${nextCard}" instead.`
              : nextField === "budget_intent"
                ? `${filledLabel} is already filled — do not re-surface that card. Next required: Budget, ` +
                  `which is conversational. Give your recommendation, talk the number through, and call ` +
                  `set_budget when the user agrees. Do not surface a card.`
                : `${filledLabel} is already filled and every required field is now set. ` +
                  `Do not surface another intake card — call propose_plan_document to articulate the plan.`;
            return JSON.stringify({ ok: false, error: "field_already_filled", message });
          }
        }

        // Already-pending guard. The matching card is already in the latest
        // assistant message and the user hasn't submitted it yet — re-
        // requesting it surfaces a duplicate card above the new prose,
        // producing the "the card is above, but you said below" confusion
        // from the dogfood log. Resolution: reject here, tell the LLM to
        // reference the existing card in prose instead. Aliases (budget,
        // schedule) collapse to budget_schedule for comparison since they
        // all render the same card. product_pricing skips the already-
        // filled guard above (no schema field) but DOES participate here.
        const aliasMap = { budget: "budget_schedule", schedule: "budget_schedule" };
        const normalizedRequested = aliasMap[card_type] || card_type;
        const normalizedPending = aliasMap[ctx?.latestPendingIntakeCardType] || ctx?.latestPendingIntakeCardType;
        if (normalizedPending && normalizedPending === normalizedRequested) {
          console.warn("[strategist:request_intake_card] rejected already_pending", {
            card_type,
            pending_card_type: ctx.latestPendingIntakeCardType,
          });
          return JSON.stringify({
            ok: false,
            error: "card_already_pending",
            message:
              `The ${card_type} card is already pending in the latest assistant message — ` +
              `the user hasn't submitted it yet. Do NOT call request_intake_card again. ` +
              `Reference the existing card in your prose instead — say "confirm in the ${card_type} card above" ` +
              `or "click Resume on the planning pill". Do not say "card below."`,
          });
        }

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
