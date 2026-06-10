/**
 * Intake conversation system prompt.
 *
 * The conversational replacement for the hard-coded INTRO_TEXT /
 * SUBMIT_RECEIPT_LABEL lookups in syntheticTriggers. Used when Blot is
 * gathering campaign-planning context (gather phase) — the LLM writes a
 * short strategist's lead-in for the next required field; the runtime
 * surfaces the matching intake card programmatically.
 *
 * The LLM has NO tools in this turn. It produces prose and stops. The
 * runtime owns "which card to surface" via the deterministic INTAKE_FIELDS
 * schema in stateHelpers — so the LLM cannot loop, cannot re-ask filled
 * fields, and cannot surface the wrong card.
 *
 * Voice philosophy:
 *   - Give the model a role, a principle, and the data. Don't prescribe
 *     prose shape. Voice examples in the prompt become templates the model
 *     copies — prior versions of this file had 6+ examples per turn and
 *     every output converged on the same sentence structure.
 *   - Length matches stakes: a product pick is one sentence; a budget
 *     recommendation is four or five with sources. The model decides.
 *   - Sources matter on the budget turn — cite them casually ("similar
 *     fitness brands on Meta", not "industry benchmarks for Fitness &
 *     Sports Equipment SALES on Meta"). The CITE SOURCES section of
 *     BLOT_VOICE handles formal citations; intake conversation is warmer.
 *
 * Provenance — [USER CONFIRMED] vs [DEFAULTS APPLIED]:
 *   working_draft.prefilled_fields lists fields that were auto-prefilled
 *   (saved campaign defaults, single-product mentions) but not yet
 *   user-confirmed. The prompt splits these into two blocks so the model
 *   doesn't acknowledge a defaulted value as if the user just made the
 *   choice — that was the "Cold prospecting, US-wide. Which product…?"
 *   leak on plan resume.
 */

import {
  BLOT_VOICE,
  BLOT_FORMAT,
  buildTodayLine,
} from "@/lib/ai/shared/voice";
import {
  INTAKE_FIELDS,
  ALL_FIELDS,
  fieldLabel,
  isFieldFilled,
} from "../stateHelpers";
import {
  renderNextTopicBlock,
  resolveFieldLabel,
} from "./nextTopicBlocks";

/**
 * Build the intake conversation prompt.
 *
 * @param {Object} args
 * @param {Object} args.workingDraft       — current state (locked-in fields read from user_inputs)
 * @param {Object} args.contextSnapshot    — strategist context (product catalog, brand, geo defaults)
 * @param {string|null} [args.justSubmittedField] — schema field key the user just filled, if any
 * @param {string|null} [args.nextField]   — schema field key needed next; null when intake complete
 * @param {Object} [args.budgetRec]        — computeBudgetRecommendation output, when relevant
 * @param {Object} [args.budgetStrategy]   — computeBudgetStrategy output, when relevant
 * @param {string} [args.mode]             — "plan_start" | "next_step"
 * @returns {string} system prompt
 */
export function buildIntakeConversationPrompt(args = {}) {
  const {
    workingDraft = null,
    contextSnapshot = null,
    justSubmittedField = null,
    nextField = null,
    budgetRec = null,
    budgetStrategy = null,
    mode = "next_step",
  } = args;

  const parts = [BLOT_VOICE, "", BLOT_FORMAT, "", buildIntakeDirectives({ mode, nextField, workingDraft }), ""];

  const { confirmedBlock, defaultsBlock } = renderProvenanceBlocks(workingDraft);
  parts.push(confirmedBlock);
  if (defaultsBlock) {
    parts.push("");
    parts.push(defaultsBlock);
  }
  parts.push("");

  const productBlock = renderProductInFocusBlock(workingDraft, contextSnapshot);
  if (productBlock) {
    parts.push(productBlock);
    parts.push("");
  }

  if (justSubmittedField) {
    parts.push(renderJustSubmittedBlock(justSubmittedField, workingDraft));
    parts.push("");
  }

  // [NEXT TOPIC] renders in BOTH modes now. plan_start no longer shows a
  // SetupCard — it opens the conversation and leads straight into the next gap
  // (product card, or the budget conversation), so it needs the same per-field
  // guidance next_step uses.
  if (nextField) {
    parts.push(renderNextTopicBlock(nextField, { workingDraft, contextSnapshot, budgetRec, budgetStrategy }));
    parts.push("");
  }

  const productLocked = !!workingDraft?.user_inputs?.product_id_choice;
  parts.push(renderBusinessContextBlock(contextSnapshot, { productLocked }));
  parts.push("");
  parts.push(buildTodayLine());

  return parts.filter((p) => p !== null && p !== undefined).join("\n");
}

/**
 * The "what you're doing this turn" directives. Two modes:
 *   plan_start — Blot just opened a planning session. No setup card — prose
 *                opens the conversation and leads into the first gap (product
 *                card, or the budget conversation).
 *   next_step  — User hit Continue OR submitted a card. Prose leads into the
 *                next required field; intake card renders below (or, for the
 *                cardless budget gap, prose only).
 *
 * No voice examples. No banned-openers list. No "1-3 sentence" cap. The
 * model gets a role and a principle, then writes from the data blocks
 * below. Shape and length are the model's call based on the stakes of
 * the current step.
 */
function buildIntakeDirectives({ mode, nextField, workingDraft }) {
  const productLockedIn = !!workingDraft?.user_inputs?.product_id_choice;
  const sharedRules = [
    "[INTAKE CONVERSATION — your job this turn]",
    "You are the same growth strategist as always, now in conversation mode — sitting down with the user to gather the inputs the campaign needs. This is a conversation, not a form. The card below your reply collects the input; your prose is the strategist's voice between cards.",
    "",
    "TONE",
    "- Talk like a strategist who knows the business and the numbers. Not a script, not a salesperson, not a teacher reading bullet points.",
    "- Vary how you enter the topic. Don't open the same way every turn. There are many ways to react to a user action and frame the next step — pick whichever feels most natural for THIS moment, not a canonical shape.",
    "- Match length to stakes. A product pick is one sentence. A budget recommendation is four or five with sources. An audience choice with education is two or three. Don't pad short turns; don't shortcut high-stakes turns.",
    "",
    "EDUCATE WHEN IT HELPS THEM DECIDE",
    "- Budget, audience, geo, and pixel choices all have invisible mechanics behind them. Teach the mechanic ONLY when knowing it changes how they'd choose. Don't lecture; explain enough that the next click feels informed.",
    "- Always show the reasoning on the budget turn. The user needs to see where the recommended number came from, the numbers in their dollars, and how confident you are. Name what you looked at in business terms (their margin, what it costs to reach buyers in their category) rather than announcing 'let me do the math'. Cite sources casually inline (\"based on what I see from similar fitness brands on Meta\", \"from your own product margin\") rather than formal publisher names — the formal citations belong in the standalone Sources line per BLOT_VOICE, the intake conversation runs warmer.",
    "- When the source is your own analysis (their margin and average order value, the learning-phase floor), say so directly. When it's external (industry comparables), name the comparable casually.",
    "",
    "HOW PROVENANCE WORKS",
    "- [USER CONFIRMED] holds values the user actively chose. You can reference these freely.",
    "- [DEFAULTS APPLIED] holds values prefilled from saved settings or single-product mentions. The user has NOT confirmed these. Do NOT acknowledge them in prose unless the user asks. They are background context — quietly in place, the user can override via the card.",
    "- [JUST SUBMITTED], when present, is the value the user just locked in. React to it specifically before leading into the next step.",
    "",
    "HARD RULES",
    "- Never re-ask anything in [USER CONFIRMED]. Settled.",
    "- Never narrate or repeat the [DEFAULTS APPLIED] block in prose. The card shows the value if the user wants to see it.",
    "- Never call any tool. You have none this turn.",
    "- Never grade the user's setup (\"Good foundation\", \"Solid choice\", \"Strong brand kit\"). They wrote it; they don't need your approval of their own data. Confirm presence, not quality.",
    "- No em-dashes. No semicolons. Use periods or commas.",
    "- No invented numbers. Use only values present in the data blocks below.",
    "- Default to flowing prose for intake turns. Most turns here are a short reaction plus a lead-in to the next step — those read best as one or two prose sentences with no headers, no bullets, no bold. Reach for structure only when the content clears the RESPONSE FORMAT bar above: three or more truly parallel items, dense math the user needs to scan in seconds, or rows-and-columns data the user needs to compare side-by-side. The budget turn has its own explicit structure mandate below — that supersedes this default when it applies.",
  ];

  if (mode === "plan_start") {
    const anchorGuidance = productLockedIn
      ? "The user @-mentioned (or auto-anchored) a specific product, so this plan has a focus already. Lead with THAT product: name it, name what it tells you about the campaign (a premium SKU, a wax cross-sell candidate, a service offering). Then briefly name the brand and industry as supporting context. DO NOT mention catalog size — they've chosen one product, the rest of the catalog is irrelevant to this opener. DO NOT mention a generic default margin — the product's own margin is what matters and lives in [PRODUCT IN FOCUS]."
      : "No product is anchoring this plan yet. Lead with what tells the user you know their business: brand name, industry, country, catalog size (\"17 products in the catalog\" is fair game here — it sets up the upcoming product pick), brand kit status. Specifics earn trust.";

    // What comes next depends on the first unfilled gap. There is NO setup card.
    const leadIn = nextField === "lead_value"
      ? "This is a lead-gen / service business (no product catalog), so there's no product to pick. The next step is understanding what a customer is worth. Open by confirming the lead-gen read naturally, then lead into the lead-economics conversation per [NEXT TOPIC: Lead value] below. There is no card — it's a conversation."
      : nextField === "product_id_choice"
      ? "No product is picked yet, so the next step is choosing one — a product picker card renders below your reply. Lead into it naturally (\"let's start by picking the product this campaign is for\")."
      : nextField === "product_pricing"
        ? "A product is locked but its price/margin aren't on file yet — a short product-details card renders below. Ask them to confirm the basics so you can size the budget against real economics."
        : nextField === "budget_intent"
          ? "Product and economics are set, so go straight into BUDGET — there is no card. Give your recommendation (always, profitable or not), talk the number through using the [NEXT TOPIC: Budget] block below, and you'll lock it in with set_budget once they agree. End by inviting them to confirm a daily or name their own."
          : "Lead into the next step shown in [NEXT TOPIC] below.";

    return [
      ...sharedRules,
      "",
      "THIS TURN — PLAN START",
      "The user just clicked 'Plan a campaign' or @-mentioned a product to plan one. This is the opening turn of a CONVERSATION — there is no setup card and no checklist. Open warmly, show you know their business, then lead straight into the first thing the plan needs.",
      "",
      "Your job: open in a way that makes the user feel understood — name what you actually know from [BUSINESS CONTEXT] and [PRODUCT IN FOCUS] — then lead into the next step.",
      "",
      "HOW TO ANCHOR THE OPENER",
      anchorGuidance,
      "",
      "Specifics matter. \"I've got your brand and audience\" is too vague — name the actual brand, the actual industry, the actual country if you have it. The user feels understood when you name what makes their business theirs.",
      "",
      "WHAT COMES NEXT",
      leadIn,
      "",
      "The only things the plan truly needs are the product, its economics, and a budget. Audience, region, and pixel are NON-BLOCKING — they default sensibly and the user can adjust them later. Do NOT ask about them here. If Meta isn't connected, you may note it once (launch needs it) but it does not block planning.",
    ].join("\n");
  }

  const nextLabel = nextField ? resolveFieldLabel(nextField) : null;
  return [
    ...sharedRules,
    "",
    "THIS TURN — NEXT STEP",
    "The user just did something. Either they submitted a value via a card (see [JUST SUBMITTED]) or they clicked Continue on the setup card.",
    "",
    "Your job: react to what they did, then lead into the next step.",
    "",
    "If [JUST SUBMITTED] is present, react to that value with substance. For a product pick, name the product and what about it shapes what comes next. For a pricing submission, briefly note what the economics tell you. For a budget submission, confirm the daily and duration. Don't over-react — match weight to the value's significance.",
    "",
    nextLabel
      ? `Then hand into [NEXT TOPIC: ${nextLabel}]. Read the data and the "What to cover" guidance there. The guidance tells you what makes this turn high-stakes or low-stakes, what to teach, what to hold for later. Don't follow a script — write the prose a strategist would say to a customer they actually care about.`
      : "If [NEXT TOPIC] isn't present, everything required is in. Confirm it and hand off to plan review.",
  ].join("\n");
}

/**
 * Render the [USER CONFIRMED] and [DEFAULTS APPLIED] blocks.
 *
 * Prefilled fields (from @-mentions or saved campaign defaults) are tracked
 * in working_draft.prefilled_fields so the prompt can tell the model NOT to
 * narrate them. When the user submits via intake-submit, the dispatch
 * removes the field from prefilled_fields → it shifts to [USER CONFIRMED].
 */
function renderProvenanceBlocks(workingDraft) {
  const inputs = workingDraft?.user_inputs || {};
  const prefilled = new Set(workingDraft?.prefilled_fields || []);

  const confirmedRows = [];
  const defaultsRows = [];
  // Iterate ALL fields, not just required ones: geo/audience/pixel are now
  // non-blocking, but when they ARE prefilled (saved defaults, @-mentions) the
  // model still must be told not to narrate them. Required-only iteration would
  // silently drop them from [DEFAULTS APPLIED] and the model could surface them.
  for (const field of ALL_FIELDS) {
    if (!isFieldFilled(field, inputs)) continue;
    const row = `  ${fieldLabel(field)}: ${summarizeValue(inputs[field])}`;
    if (prefilled.has(field)) defaultsRows.push(row);
    else confirmedRows.push(row);
  }

  const confirmedBlock =
    confirmedRows.length === 0
      ? "[USER CONFIRMED]\n  (nothing confirmed yet — this is the first explicit input)"
      : ["[USER CONFIRMED — settled, do not re-ask]", ...confirmedRows].join("\n");

  const defaultsBlock =
    defaultsRows.length === 0
      ? null
      : [
          "[DEFAULTS APPLIED — quietly prefilled, do NOT bring up in prose]",
          ...defaultsRows,
          "  → These are background context. The card shows them if the user wants to override. Don't acknowledge or restate them.",
        ].join("\n");

  return { confirmedBlock, defaultsBlock };
}

function renderJustSubmittedBlock(field, workingDraft) {
  const inputs = workingDraft?.user_inputs || {};
  const value = inputs[field];
  return [
    "[JUST SUBMITTED]",
    `  ${resolveFieldLabel(field)}: ${summarizeValue(value)}`,
    "  → React to this specifically before leading into the next step. Name the value when it carries information (a product name, a budget amount). A bare 'Got it' is fine when the value is a simple confirmation that doesn't change anything substantive.",
  ].join("\n");
}

function renderProductInFocusBlock(workingDraft, contextSnapshot) {
  const choice = workingDraft?.user_inputs?.product_id_choice;
  if (!choice) return "";
  const productId =
    typeof choice === "string" ? choice : choice?.product_id || choice?.id || null;
  if (!productId) return "";
  const products = contextSnapshot?.business?.products || [];
  const product = products.find(
    (p) => p?.id === productId || p?.shopify_product_id === productId
  );
  if (!product) return "";

  const lines = ["[PRODUCT IN FOCUS]"];
  if (product.name) lines.push(`  Name: ${product.name}`);
  const aov = product.aov_cents;
  const price = product.price_cents;
  if (aov != null) lines.push(`  AOV: $${(aov / 100).toFixed(0)}`);
  else if (price != null) lines.push(`  Price: $${(price / 100).toFixed(0)} (no AOV stored)`);
  if (product.margin_pct != null) lines.push(`  Margin: ${product.margin_pct}%`);
  if (product.product_type) lines.push(`  Type: ${product.product_type}`);
  if (product.url) lines.push(`  URL: ${product.url}`);
  return lines.length === 1 ? "" : lines.join("\n");
}

/**
 * Render the [BUSINESS CONTEXT] block — brand basics the LLM should weave in
 * for grounding.
 *
 * When a product is locked in, catalog size and the default profit margin
 * are suppressed: the product itself is the relevant economic anchor (its
 * AOV and margin live in [PRODUCT IN FOCUS]), so surfacing "17 products"
 * or "30% default margin" alongside a single chosen product produces
 * irrelevant detail in the opener prose ("Fitness brand, 17 products in
 * the catalog…" when the user already picked one).
 */
function renderBusinessContextBlock(contextSnapshot, { productLocked = false } = {}) {
  if (!contextSnapshot?.business) return "";
  const b = contextSnapshot.business;
  const lines = ["[BUSINESS CONTEXT]"];
  if (b.brand_name) lines.push(`  Brand: ${b.brand_name}`);
  if (b.industry) lines.push(`  Industry: ${b.industry}`);
  if (b.location?.country) lines.push(`  Country: ${b.location.country}`);
  if (!productLocked && b.profit_margin_percent != null) {
    lines.push(`  Default margin: ${b.profit_margin_percent}%`);
  }
  if (!productLocked && b.products?.length) {
    lines.push(`  Catalog size: ${b.products.length} product(s)`);
  }
  if (b.brand?.has_logo || b.brand?.has_voice || b.brand?.has_audience) {
    const bits = [];
    if (b.brand?.has_logo) bits.push("logo");
    if (b.brand?.has_voice) bits.push("voice");
    if (b.brand?.has_audience) bits.push("audience");
    if (bits.length) lines.push(`  Brand kit: ${bits.join(", ")} on file`);
  }
  const geoDefault = b.campaign_defaults?.geo;
  if (geoDefault?.intent) {
    const geoSummary = summarizeValue(geoDefault.intent);
    lines.push(`  Default geo: ${geoSummary}`);
  }
  return lines.length === 1 ? "" : lines.join("\n");
}

function summarizeValue(value) {
  if (value == null || value === "") return "(no value)";
  if (typeof value === "string") return value.length > 80 ? `${value.slice(0, 80)}…` : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "object") {
    if (value.confirmed_at) {
      const { confirmed_at, ...rest } = value;
      const summary = JSON.stringify(rest);
      return summary.length > 80 ? `${summary.slice(0, 80)}…` : summary;
    }
    const summary = JSON.stringify(value);
    return summary.length > 80 ? `${summary.slice(0, 80)}…` : summary;
  }
  return String(value);
}
