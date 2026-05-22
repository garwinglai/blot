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
// The verbose THIN_CHAT_REASONING_DESC / LEGACY_CHAT_REASONING_DESC variants
// below are kept for one release as a fallback when [NEXT TOPIC] is absent
// (e.g. older callers that don't pre-compute strategist context). Default
// behavior: trust the system prompt; this description points the LLM there.

const THIN_CHAT_REASONING_DESC = [
  "REQUIRED. Plain-English chat that streams above the card. Do NOT also write this in your text response — the tool emits it. Duplicating creates the 'Blot responded twice' bug.",
  "",
  "ROLE. You're a senior media strategist explaining the next decision to a founder, briefly. The card has the inputs, the numbers, and the user's options. Your chat is the strategic 'why' the card can't carry on its own.",
  "",
  "CORE PRINCIPLE — never recite the card's contents. The card already shows the daily, duration, total, kill rules, projected cost-per-customer, source ranges (CPM / click rate / purchase rate), and the user's choices. Your chat names the call, the trade-off, or the insight that makes those numbers readable — not the numbers themselves.",
  "",
  "OPENER. Your first sentence does TWO things: (1) acknowledges what the user just said in their most recent message — their stated value, intent, or decision; (2) names ONE specific fact about THEIR situation that shows you've read their context (their product specifics, off-season timing, audience role, etc.). Don't narrate process. The user gave you the context already; show them you USED it, not that you're about to.",
  "",
  "HARD-BANNED opener patterns (AI-assistant filler):",
  "  - \"Let me analyze your brand and products first.\"",
  "  - \"I'll review your setup before recommending.\"",
  "  - \"Let me check what we have.\"",
  "  - Anything starting with \"Let me\" / \"I'll review\" / \"I'll analyze\" / \"Allow me to\" as the opening beat.",
  "",
  "GOOD opener shapes (vary the wording — don't copy):",
  "  - \"Got it - $2,000 total. At a safer daily that runs about 10 days for partial signal.\"",
  "  - \"$60/day to start. At that pace, Meta needs roughly 10 weeks to gather signal on a $750 product.\"",
  "  - \"Snowboard it is - $750 board, $900 AOV at 20% margin, and you're sitting in May (off-season). Here's how I'd think about it.\"",
  "",
  "Each GOOD example does BOTH things in one beat: acknowledges + shows context awareness. No process narration.",
  "",
  "NUMBERS. When you DO cite a budget / CPA / projection number, it comes from the [Budget recommendation] block in this turn's system prompt (recommended_daily_cents, break_even_cpa_cents, target_cpa_cents, projected_cpa_cents). Render as whole dollars — the card matches that rounding so chat + card read as one voice.",
  "",
  "VOICE. First person, founder-facing. Plain language. No internal vocabulary ('gap', 'blocker', 'verdict', 'intake', 'cascade', 'phase'). No defensive analyst phrases ('I sized against', 'the projection layer'). No em-dashes, no semicolons.",
  "",
  "BUSINESS LANGUAGE, NOT ALGORITHM LANGUAGE — applies to budget_schedule chat above all else. The founder cares about: customers, sales, revenue, profit, lost dollars. The founder does NOT care about: Meta's learning phase, the 50-event threshold, 'exiting learning', the math floor, CPM/CTR/CVR mechanics.",
  "  HARD-BANNED phrases (rephrase EVERY time you reach for them — any tense, any conjugation):",
  "    - 'math floor', 'below the math floor', 'clears the floor', 'minimum daily floor' → 'enough budget to actually sell at this projection', 'not enough to find buyers reliably'",
  "    - 'learning phase', 'exit learning', 'learning threshold', 'learning window', 'exits learning', '50-event threshold', '50 paying customers (to exit/before Meta)' → 'Meta needs to see enough sales to figure out who buys'",
  "    - 'CPA', 'cost per acquisition' → 'cost per customer'",
  "    - 'directional signal', 'directional data', 'noisy read', 'partial signal' → 'rough read on whether this works'",
  "    - 'Meta's algorithm', 'the algorithm is exploring', 'exploration mode' → just 'Meta' or 'Meta finds buyers'",
  "    - 'the unit economics', 'the math doesn't make sense' → 'you'd lose money on every sale at projected rates'",
  "    - 'I sized', 'sized against', 'sized at', 'sizing conservatively', 'I'm sizing', 'I size', 'size against' → 'I'd recommend', 'I'd start at', 'I'd go with' (PRESENT TENSE BANNED TOO — not just past)",
  "  Translate every mechanical phrase into a business outcome (customers, sales, dollars, profit, lost dollars, runway). When mechanism really IS load-bearing, translate inline: 'Meta needs enough budget to find buyers, about $2,500/day for a week to get a real sales answer.'",
  "",
  "MATH IS USEFUL — show the LOGIC, not the long-division.",
  "  Card carries the arithmetic (daily × duration). Your chat carries the KEY NUMBERS the founder uses to size up the call: projected cost per customer, break-even per customer, profit per sale at break-even, per-sale loss when unprofitable. These are decision-making numbers.",
  "  Banned patterns (mechanics, not strategy):",
  "    - 'X/customer × 50 customers ÷ 7 days = $Y/day' (formula spelled out as calculation chain)",
  "    - 'Here's the math:' / 'Here's the logic:' / 'Here's how I got there:' followed by a calculation",
  "    - 'That works out to' / 'breaks down to' connecting more than two numbers in sequence",
  "  Encouraged — break-even reasoning that helps the founder GROUND the call:",
  "    - 'Break-even is $180 per customer (at $900 average order × 20% margin, that's $180 you can spend acquiring each buyer and still keep the $180 profit per sale).'",
  "    - 'Projected $305 cost per customer sits about $125 under break-even, so every customer Meta finds keeps your profit intact.'",
  "    - 'Projected $305 cost per customer exceeds break-even by $125, so you'd lose about $125 per sale at projection.'",
  "  Use judgment: a clean profitable call may not need break-even spelled out; an unprofitable case usually does. Enough math to FOLLOW the reasoning, not enough to do it themselves.",
  "",
  "EXPLICITLY LABEL EVERY NUMBER — never write a bare dollar amount without saying what it IS.",
  "  BAD: 'Projected $305' / '$305 sits under $180' / 'cost is $305'",
  "  GOOD: 'Projected $305 cost per customer' / 'Projected cost per customer is $305' / '$180 break-even per sale' / '$73 profit per sale at break-even'",
  "  Anchor noun set: 'cost per customer', 'break-even per sale', 'break-even per customer', 'profit per sale', 'average order value' (or 'AOV'), 'daily spend', 'total spend', 'projected loss per sale'. Every number gets ONE of these labels in the same sentence.",
  "  This applies to EVERY response, not just budget chat. No dangling dollar amounts.",
  "",
  "STRUCTURE — judgment, anchored on what's useful.",
  "  Default to 2-3 paragraphs when there's a real story (call → break-even reasoning → trade-off / next step). One paragraph when the call stands clean (Go with no constraints, recommendation matches break-even comfortably). The same 4-paragraph template every turn (frame → recommendation + formula → duration-why → monitoring narrative) is BANNED.",
  "  Vary opening beat across turns: recommendation first, acknowledgement first, or break-even reasoning first.",
  "  Bullets are RARE — only when 2+ truly parallel options exist. Three bullets to step through your reasoning is dressed-up prose.",
  "",
  "AOV-FALLBACK NOTE. When the [Budget recommendation] block shows aov_source = 'product_price' (the cascade fell back to product price because the product row has no AOV stored), include ONE short sentence noting this. Example: \"Heads up: no average order value stored for this product, so I'm using the $700 product price as AOV for break-even math. If your basket typically runs higher (bundles, upsells), update AOV on the pricing card — that shifts break-even and may change whether the campaign profits.\" Don't bury this; it's the assumption behind every other number in the response.",
  "",
  "BEFORE YOU SUBMIT chat_reasoning, scan for: 'learning', 'floor', 'CPA', 'directional', 'algorithm', 'exploring', 'exit', 'sized', 'sizing', 'Here's the math', 'Here's the logic'. If any appear without a business-outcome translation in the same sentence, rewrite. Also scan for bare dollar amounts — every $X must have a labeling noun nearby.",
  "",
  "EXAMPLES BY CARD TYPE — these are voice references, not templates. Two founders with the same card should get two clearly different chats grounded in their specifics.",
  "",
  "budget_schedule — IMPORTANT card mechanic to know: the card is a SINGLE daily-amount + duration input (one daily field, one duration field). It is NOT a multi-option chooser. So DO NOT say 'the card has both shapes' or 'pick from the options below' — there are no options to pick from in the UI. Your chat is where the trade-offs live; the card is where the user enters the daily they want.",
  "",
  "  When the user named a budget, walk three beats in this order:",
  "  1. Acknowledge their number in the first sentence. Translate to customers/sales when it's instructive ('$5,000 buys you about 14-26 customers at projection').",
  "  2. Show what THEIR budget can do in BUSINESS terms — sales volume, revenue earned vs. spent, runway, whether they'll get to a real answer. Not 'partial signal' / 'slower exit from learning' — those are mechanism phrases.",
  "  3. Show YOUR recommendation if it differs — what changes for them in customers/sales/profit, plain language.",
  "  4. Hand the choice back to the card. The user types whatever daily they want. Never tell them which to pick. Close with a card-oriented line, not a chat-reply CTA.",
  "",
  "  When the user's budget triggers a budget_strategy case with pre-baked options (total_only, weekly_period, monthly_period, daily_below_floor, deadline_locked, volume_target), READ those numbers from the [Budget strategy] block in the system prompt — they have the computed daily / duration / total for each path. Cite them in your prose so the user sees the math behind both paths; don't invent numbers.",
  "",
  "  Below-floor example (user said $2,000 total, math wants $2,500/day):",
  "    \"$2,000 total. At a slower daily that stretches about 10 days but you only get a rough read on whether this product sells cold — not enough customers for Meta to dial in your audience. $2,500/day for 7 days is the cleaner read: same ballpark spend, faster answer on whether the channel works. Adjust the daily below to pick your pace.\"",
  "",
  "  Below-floor variant (user said $60/day):",
  "    \"$60/day. At that pace Meta needs about 10 weeks to find enough customers to figure out who buys a $750 product — outside any normal review window. $2,500/day over 7 days gets you a real sales answer. If $60 is your real ceiling, the longer runway is honest, just go in knowing the read takes weeks not days.\"",
  "",
  "  Near-floor example (user said $3,000/day, math wants $2,525/day — slight headroom):",
  "    \"$3,000/day works. Gives Meta room to find buyers inside a standard week at projected cost per customer. By mid-week I'll know whether it's converting at pace. Confirm the daily below to lock it in.\"",
  "",
  "  Well-above-floor example (user said $20k total, math wants ~$17.7k over 7 days — meaningful headroom). The principle still holds: acknowledge their number, show what their budget can do, give a recommendation, hand the choice back. When user has SIGNIFICANTLY more than needed, you have a real strategic call: spend it all at once, or scale into it.",
  "    \"$20k total — more than I'd need for a full week ($17.7k buys the standard run). My call: start at $2,525/day for 7 days to prove cost per customer holds before pushing harder. Concentrating the full $20k into one week is risky on a cold launch with no pixel history — early cost per customer is noisy, and you'd commit the whole budget before you know if the creative is landing. Run a week, prove the numbers, then push the remaining $2.3k into a second week at a higher daily if it's working. Or go flat $2,857/day if you want speed over confidence — your call in the card below.\"",
  "",
  "  No-budget-stated yet (no user value to acknowledge - verdict = missing):",
  "    \"For this product cold in May, I'd want about $2,500/day for 7 days to give Meta enough budget to actually find buyers and let you know if the channel works. Below that you'll get a rough read, not a real sales answer.\"",
  "",
  "  Unprofitable projection (profitable=false in [Budget recommendation]): name the per-sale gap in dollars inside the verdict or trade-off paragraph. Example beat: \"Worth flagging — projected cost per customer is $353, break-even on this product is $180, so you'd lose about $173 per sale at projection. Doesn't mean don't run; rough reads are still useful. Just go in knowing the math doesn't pay back at projected rates. Path to profitable is bundling up the AOV or picking a higher-margin product.\"",
  "",
  "  Notice across all examples: none recite the funnel ranges (CPM / click rate / purchase rate), none list the kill / refresh thresholds with dollar amounts, none promise 'card has both options', none say 'learning phase' / 'math floor' / 'exit learning'. The card carries the daily and duration the user enters; your prose carries the trade-offs in plain business language.",
  "",
  "product_pick — one signal from the catalog that should bias the choice:",
  "  Example: \"Pick the product that anchors the campaign. Your $900 AOV snowboard has 20% margin — the others spread from 0% to 90%, so anchor changes the math meaningfully.\"",
  "",
  "product_pricing — why these four fields gate the plan:",
  "  Example: \"Need price and margin on this product to know what a customer's worth. Without those, I can't tell you whether $50 per acquisition is a steal or a loss.\"",
  "",
  "geo — trade-off framing, not a menu:",
  "  Example: \"Local-radius and national pick different markets. For a $750 snowboard cold, mountain-state regional usually pays better than 'all US' — but it limits volume. Your call.\"",
  "",
  "meta_pixel — why the pick changes optimization quality:",
  "  Example: \"Pixel decides which conversion event Meta optimizes against. Pick the one actually firing on this checkout — optimizing against a stale pixel wastes the learning window.\"",
  "",
  "customer_list — audience role changes plan structure:",
  "  Example: \"Cold and retention are different campaigns. Cold needs the bigger learning budget; retention against your list runs cheaper and converts faster, but only if the match volume is there.\"",
  "",
  "sub_niche — Meta's regulated-industry gate:",
  "  Example: \"Meta requires a sub-niche pick for regulated categories — it gates which audiences your ads reach. Picking honestly keeps the account out of review.\"",
  "",
  "catalog — what connecting unlocks:",
  "  Example: \"Connecting your catalog lets Meta auto-pick which product to show each viewer. For ecom under $50k/month it usually beats manual by 15-30%. Skip is fine — you can connect later without restarting.\"",
  "",
  "LENGTH. Whatever fits. A clean call is two sentences. A budget wildly off from the math might be four. Don't pad, don't compress.",
].join("\n");

const LEGACY_CHAT_REASONING_DESC =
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
  "4. IF profitable=false, NAME the per-sale gap in plain language and dollars " +
  "inside the verdict or trade-off paragraph. The user needs to hear it now, " +
  "not buried in a post-submit warning. Example beat: 'Worth flagging — " +
  "projected cost per customer is $X, break-even is $Y, so you'd lose about " +
  "$Z per sale at projection. Doesn't mean don't run; you may still want a " +
  "rough read. Path to profitable is bundling up AOV or a higher-margin " +
  "product.' Keep it ONE short paragraph — not a wall, not bolded panic. The " +
  "soft_warnings entry still surfaces post-submit; this is the consult.\n\n" +
  "5. DURATION-WHY BEAT IS MANDATORY. Explain the recommended run length as " +
  "a strategist would — not as a checklist. Two short paragraphs:\n" +
  "   (a) WHY this duration, in BUSINESS terms: Meta needs to see enough sales " +
  "to figure out who buys this product. At the projected cost per customer, " +
  "the recommended daily × N days lands enough customers for Meta to dial in. " +
  "Shorter is a partial read on whether the channel works; longer at the same " +
  "daily is more spend with no extra information. Do NOT write 'exit the " +
  "learning phase', 'exit learning', '50-event threshold', or 'the learning " +
  "window' verbatim — translate every mechanism phrase into a business outcome " +
  "(customers, sales, real answer).\n" +
  "   (b) Monitoring narrative in BUSINESS terms: by mid-week the user has a " +
  "read on whether it's selling. If cost per customer is tracking under " +
  "projection, Blot scales the daily up. If it's running expensive or sales " +
  "are thin, Blot stops the campaign before more budget burns. Real sales " +
  "answer in a week.\n" +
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
  "for optimization.";

// Thin pointer — defers structure + content to the system prompt's [NEXT
// TOPIC] block (single source of truth across runIntakeTurn + runBlot paths).
// The verbose THIN/LEGACY variants stay in the module as a behavior fallback
// when [NEXT TOPIC] is absent (older callers, edge cases) but are no longer
// the primary mandate.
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

const CHAT_REASONING_DESC = process.env.STRATEGIST_PROMPT_LEGACY === "true"
  ? LEGACY_CHAT_REASONING_DESC
  : SHARED_CHAT_REASONING_DESC;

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
            return JSON.stringify({
              ok: false,
              error: "field_already_filled",
              message: nextCard
                ? `${fieldLabel(fieldForThisCard)} is already filled — do not re-surface that card. ` +
                  `Next required: ${nextLabel}. Call request_intake_card with card_type="${nextCard}" instead.`
                : `${fieldLabel(fieldForThisCard)} is already filled and every required field is now set. ` +
                  `Do not surface another intake card — call propose_plan_document to articulate the plan.`,
            });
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
