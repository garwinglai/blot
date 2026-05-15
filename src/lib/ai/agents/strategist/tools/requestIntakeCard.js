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
        chat_reasoning: z.string().min(40).describe(
          "REQUIRED. Plain-English explanation streamed as chat above the card. " +
          "DO NOT also write this in your text response — the tool emits it for " +
          "you. Duplicate creates the 'Blot responded twice' bug.\n\n" +
          "═══════ FOR card_type = budget_schedule ═══════\n\n" +
          "── HARD CONSTRAINTS ──\n\n" +
          "1. MUST READ these four numbers from the [Budget recommendation] " +
          "block in the system prompt. Do not compute, do not substitute. Render " +
          "each as a WHOLE DOLLAR ($3,893 not $3,892.86). The card uses the same " +
          "whole-dollar rounding for its prefill, so chat and card always match.\n" +
          "   - recommended_daily_cents → the daily $/day you're recommending\n" +
          "   - break_even_cpa_cents    → break-even cost per customer\n" +
          "   - target_cpa_cents        → target cost per customer (70% of break-even)\n" +
          "   - projected_cpa_cents     → projected cost per customer at this budget\n\n" +
          "2. WHEN [Funnel estimator] block exists, cite the THREE metric ranges " +
          "verbatim with their source publishers (e.g. 'CPM $X-$Y per WordStream 2025'). " +
          "Use the LOW/HIGH of each range as given — do not make up a 'high end' that " +
          "isn't in the data.\n" +
          "   - cpm_cents.low / .high + sources\n" +
          "   - ctr_pct.low / .high + sources\n" +
          "   - cvr_pct.low / .high + sources\n" +
          "   - projected_cpa_range_cents.low / .high\n\n" +
          "3. WHEN no funnel estimator (calibrated past data or relevance match instead), " +
          "cite that source: 'Based on N past ad sets matched at <segment>'. Same " +
          "principle — name the source.\n\n" +
          "4. IF profitable=false, do NOT articulate profitability in THIS chat_reasoning. " +
          "No loss-per-sale flag, no break-even framing, no levers, no 'push through " +
          "anyway' closing. The profitability concern surfaces in a separate " +
          "warnings_review turn AFTER the user picks a budget. THIS turn is the budget " +
          "call + schedule explanation only.\n\n" +
          "5. DURATION-WHY BEAT IS MANDATORY. Explain the recommended run length as " +
          "a strategist would — not as a checklist. Two short paragraphs:\n" +
          "   (a) WHY this duration: Meta's algorithm needs ~50 paying customers to " +
          "exit the learning phase. At the projected per-customer cost, the " +
          "recommended daily × N days hits that threshold. Shorter is partial data; " +
          "longer is noise after the signal is clear.\n" +
          "   (b) Monitoring narrative: by mid-week the user has a read on whether " +
          "it's converting. If cost-per-customer is tracking under projection, Blot " +
          "scales the daily up. If it's running expensive or volume is thin, Blot " +
          "stops the campaign before more budget burns. Definitive answer in a week.\n" +
          "   Do NOT bullet 'Day 3 kill / Day 5 refresh / Day 5 scale' with exact " +
          "dollar thresholds. Those are operational mechanics Blot runs " +
          "automatically. Strategist voice, two short paragraphs, no bullets.\n\n" +
          "── VOICE ──\n\n" +
          "You are talking to a FOUNDER OR BUSINESS OWNER — not a fellow strategist, " +
          "an engineer, or a teammate inside Blot. Plain customer-facing language. The " +
          "user wants to know 'is this a good number for my business, and why?' — not " +
          "'how does Blot's projection algorithm work?'.\n\n" +
          "EXPLICIT NAMING (avoid vague pronouns and internal verbs):\n" +
          "- Say 'campaign' when you mean the ad campaign. Don't write 'plan' alone " +
          "with no object — 'plan for X' reads ambiguous (a meal plan? a trip?). " +
          "Say 'plan the campaign for X' or 'campaign for X' so the user knows what " +
          "you're talking about.\n" +
          "- Say 'budget' or 'daily spend' — never 'size this', 'size the budget', " +
          "'size the test'. The user doesn't think in terms of you 'sizing' anything; " +
          "they think about what they spend.\n" +
          "- Say 'launch' or 'go live' when referring to the campaign starting to run. " +
          "Don't say 'push to Meta' (that's internal).\n" +
          "- Don't use the words 'gap', 'block', 'blocker', 'soft', 'hard', 'verdict', " +
          "'intake', 'cascade' — these are our internal categorization vocabulary. " +
          "Translate to the actual thing (Meta ad account, conversion pixel, customer " +
          "list) and the user-facing consequence (going live, tracking sales, finding " +
          "lookalikes).\n\n" +
          "AVOID EXPOSING IMPLEMENTATION DETAILS:\n" +
          "- Don't explain 'I sized against the high end because if the auction came " +
          "in expensive the budget would underdeliver'. That's how the system reasons; " +
          "the user just wants the recommendation.\n" +
          "- Don't narrate the math step-by-step ('$P × 50 ÷ 7 = $X/day'). Cite the " +
          "result.\n" +
          "- Don't say 'Meta needs 50 paying customers in 7 days to learn' as a " +
          "system constraint — phrase as advice ('this budget gives Meta enough " +
          "learning signal to optimize in a week').\n" +
          "- Punctuation: NO em-dashes, NO semicolons. Plain periods.\n\n" +
          "FREEDOM: structure, ordering, opening, and length are your call. You " +
          "can lead with the recommendation, lead with the economics, lead with the " +
          "profitability flag, whatever reads best. You can use bullets, paragraphs, " +
          "bold sub-heads — match the situation. Just make sure all required numbers " +
          "and source citations are in there, and the user finishes reading knowing " +
          "the recommended daily, why it works for their economics, and where the " +
          "projection came from.\n\n" +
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
          "for optimization."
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
