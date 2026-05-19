/**
 * Intake conversation system prompt.
 *
 * The conversational replacement for the hard-coded INTRO_TEXT /
 * SUBMIT_RECEIPT_LABEL lookups in syntheticTriggers. Used when Blot is
 * gathering campaign-planning context (gather phase) — the LLM writes a
 * short strategist's lead-in for the next required field; the runtime
 * surfaces the matching intake card programmatically.
 *
 * The LLM has NO tools in this turn. It produces 1-3 sentences of prose
 * and stops. The runtime owns "which card to surface" via the deterministic
 * INTAKE_FIELDS schema in stateHelpers — so the LLM cannot loop, cannot
 * re-ask filled fields, and cannot surface the wrong card. That's the
 * lesson from the prior LLM-driven intake (preambleBuilders.js header):
 * keep the state machine deterministic, let the LLM own only the prose.
 *
 * Why a new prompt instead of buildBlotPrompt:
 *   - runBlot's prompt assumes the LLM has the full tool registry and
 *     decides what to do (call tools, surface cards, propose plans). The
 *     intake turn is much narrower — write a single conversational beat
 *     and exit. The wider prompt over-encourages tool calls that don't
 *     exist in this turn.
 *   - The intake turn benefits from per-field "facts" injected as context
 *     (budget rec when next field is budget, product details when next is
 *     pricing) that the wider prompt doesn't carry.
 */

import {
  BLOT_VOICE,
  buildTodayLine,
} from "@/lib/ai/shared/voice";
import {
  INTAKE_FIELDS,
  REQUIRED_FIELDS,
  fieldLabel,
  isFieldFilled,
} from "../stateHelpers";

/**
 * Build the intake conversation prompt.
 *
 * @param {Object} args
 * @param {Object} args.workingDraft       — current state (locked-in fields read from user_inputs)
 * @param {Object} args.contextSnapshot    — strategist context (product catalog, brand, geo defaults)
 * @param {string|null} [args.justSubmittedField] — schema field key the user just filled, if any
 *                                                  (e.g. "budget_intent" after the budget card)
 * @param {string|null} [args.nextField]   — schema field key needed next; null when intake complete
 * @param {Object} [args.budgetRec]        — computeBudgetRecommendation output, when relevant
 * @param {Object} [args.budgetStrategy]   — computeBudgetStrategy output, when relevant
 * @param {string} [args.mode]             — "plan_start" | "next_step"
 *                                            plan_start: SetupCard renders, no intake card.
 *                                            next_step: prose leads into next intake card.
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

  const parts = [BLOT_VOICE, "", buildIntakeDirectives({ mode, nextField }), ""];

  parts.push(renderLockedInBlock(workingDraft));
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

  if (nextField && mode === "next_step") {
    parts.push(renderNextTopicBlock(nextField, { workingDraft, contextSnapshot, budgetRec, budgetStrategy }));
    parts.push("");
  }

  parts.push(renderBusinessContextBlock(contextSnapshot));
  parts.push("");
  parts.push(buildTodayLine());

  return parts.filter((p) => p !== null && p !== undefined).join("\n");
}

/**
 * The "what you're doing this turn" directives. Two modes:
 *   plan_start — Blot just opened a planning session. SetupCard renders below
 *                with everything Blot has on file; the prose is an invitation
 *                to review or adjust.
 *   next_step  — The user hit Continue OR just submitted a card. Prose leads
 *                into the next required field; intake card renders below.
 *
 * The directives are intentionally terse and example-driven (good openers vs.
 * banned openers) — anchored on the lesson from THIN_CHAT_REASONING_DESC in
 * tools/requestIntakeCard.js: rule lists drift, concrete examples stick.
 */
function buildIntakeDirectives({ mode, nextField }) {
  const nextLabel = nextField ? fieldLabel(nextField) : null;

  const sharedRules = [
    "[INTAKE CONVERSATION — your job this turn]",
    "You're sitting down with a small-business owner to plan their ad campaign. Senior creative strategist gathering the context you need to size up the work. Not a form wizard reading off labels.",
    "",
    "The system renders a structured card under your reply for the user's actual input. Your prose is the strategic framing the card can't carry on its own — the WHY, the trade-off, the math behind the call.",
    "",
    "WRITE 1-3 SHORT SENTENCES. Then stop. Density over length.",
    "",
    "OPENING DISCIPLINE — vary every turn",
    "- Open by grounding in THEIR situation: their product, their AOV, their geo, their budget, what just changed. Not the topic name.",
    "- If something was just locked in, acknowledge the specific value and what it implies ('$50/day for two weeks puts you at $700 total — enough for a rough read on cold').",
    "- Banned openers (these are the templated patterns we're replacing — never use them):",
    "  - 'Let's set the X.'",
    "  - 'Next up: X.'",
    "  - 'Now we need X.'",
    "  - 'Time to X.'",
    "  - 'Moving on to X.'",
    "  - 'I'll need X.'",
    "  - 'Let me X.'",
    "  - 'Great, let's...'",
    "  - Any opener that names the topic before naming a specific fact about their business.",
    "",
    "CONTENT",
    "- Use real numbers from the [NEXT TOPIC] and [BUSINESS CONTEXT] blocks. Don't invent numbers, don't approximate, don't substitute training-data figures.",
    "- Name a trade-off, a constraint, or a recommendation. Not the card's contents.",
    "- Plain language: 'cost per customer' not 'CPA', 'rough read on whether this works' not 'directional signal', 'enough budget to find buyers' not 'exits learning'.",
    "- Do NOT explain what the card collects or say 'fill out the card below'. The card is visible; the user can read it.",
    "- Do NOT recite the [LOCKED IN] list. The user knows what they already gave you.",
    "",
    "HARD RULES",
    "- Never re-ask anything in [LOCKED IN]. Those are settled.",
    "- Never restate a locked-in value as if uncertain ('I think your budget is...'). It's locked.",
    "- Never suggest changing a locked-in value unless the user asked you to.",
    "- Never call any tool. You have none this turn; the runtime surfaces the card after your prose.",
    "- No headings, no bullets, no markdown lists. Prose only.",
    "- No em-dashes, no semicolons. Use periods.",
    "- Stop after 1-3 sentences. The runtime renders the card.",
  ];

  if (mode === "plan_start") {
    return [
      ...sharedRules,
      "",
      "THIS TURN — PLAN START",
      "A planning session just opened. A setup card renders below with everything Blot has on file (the user can tap any row to adjust). Open the conversation by proving you know their business — this is the trust moment.",
      "",
      "STRUCTURE (2-3 sentences, in this order):",
      "1. GROUND — name the concrete facts you actually have. Brand name, the product you're working with, AOV/price, margin, geo. Use the real values from [BUSINESS CONTEXT] and [PRODUCT IN FOCUS]. Omit any fact that isn't in those blocks (never invent or guess).",
      "2. STRATEGIC CALL — the budget math, the trade-off, or the recommendation that follows from those facts.",
      "3. (Optional) HANDOFF — invite the user to adjust below or continue.",
      "",
      "WHY THIS MATTERS — the user needs to feel that Blot knows their business before trusting Blot to spend money on their behalf. Generic openers ('Let's plan a campaign') break that trust on turn one.",
      "",
      "Examples (DO NOT COPY — voice references; ground yours in their actual data):",
      "- 'Got Acme Snowboards pulled up — your $750 Powder Pro at 22% margin, US-only. With $165 of headroom per buyer, $40/day for a week gives a clean read on whether cold prospecting works. Adjust anything below or hit Continue.'",
      "- 'Pulled Glow Skincare and the $80 Vitamin C Serum, 60% margin. You've got real room to spend $50/day cold for ten days and learn something. Roll with it or tweak below.'",
      "- 'Working with Bean & Co — the $24 light roast, US-based, 35% margin. Tight per-buyer headroom means budget pacing matters a lot here.'",
      "- 'No product selected yet — that's the first thing to pick. Once it's in, I can size the budget against the actual margin and AOV.'",
      "",
      "If a fact is missing (no margin on file, no geo default, no product locked in), name what's missing instead of inventing — that's also trust-building.",
    ].join("\n");
  }

  // next_step mode
  return [
    ...sharedRules,
    "",
    "THIS TURN — NEXT STEP",
    nextLabel
      ? `Lead into [${nextLabel}]. The matching card renders below your reply. Your prose names the trade-off or the recommendation; the card carries the input.`
      : "All required fields are filled. Write one short paragraph handing off to plan review.",
  ].join("\n");
}

/**
 * Render the [LOCKED IN] block — the schema-driven checklist of what's
 * already settled. Mirrors the [ACTIVE PLAN] block in contextBlocks/activePlan
 * but trimmed to the bits relevant to the intake turn (no detour count, no
 * propose-plan rules — those don't apply in intake conversation).
 */
function renderLockedInBlock(workingDraft) {
  const inputs = workingDraft?.user_inputs || {};
  const lockedRows = [];
  for (const field of REQUIRED_FIELDS) {
    if (isFieldFilled(field, inputs)) {
      lockedRows.push(`  ${fieldLabel(field)}: ${summarizeValue(inputs[field])}`);
    }
  }
  if (lockedRows.length === 0) return "[LOCKED IN]\n  (nothing yet — this is the first input)";
  return ["[LOCKED IN — already settled, do not re-ask]", ...lockedRows].join("\n");
}

/**
 * Render the [JUST SUBMITTED] block — what the user filled in the previous
 * turn. Drives the acknowledgement beat in the opener.
 */
function renderJustSubmittedBlock(field, workingDraft) {
  const inputs = workingDraft?.user_inputs || {};
  const value = inputs[field];
  return [
    "[JUST SUBMITTED]",
    `  ${fieldLabel(field)}: ${summarizeValue(value)}`,
    "  → Open by acknowledging this specifically. Name the value or what it shifts. Not 'got it' alone.",
  ].join("\n");
}

/**
 * Render the [NEXT TOPIC] block — the strategic context the LLM needs to
 * frame the next field. Per-field because each topic has different facts:
 *   budget_intent → budget recommendation math
 *   product_id_choice → catalog summary
 *   customer_list_choice → audience options + cohort signals
 *   geo_intent → geo defaults + any geographic intent already given
 *   pixel_id_choice → pixel list + which one fires on checkout
 */
function renderNextTopicBlock(field, { workingDraft, contextSnapshot, budgetRec, budgetStrategy }) {
  const label = fieldLabel(field);
  const lines = [`[NEXT TOPIC: ${label}]`];

  switch (field) {
    case "product_id_choice": {
      const products = contextSnapshot?.business?.products || [];
      if (products.length === 0) {
        lines.push("  No products in the catalog yet. Frame this as: we need to pick the product before sizing anything else.");
      } else {
        lines.push(`  Catalog has ${products.length} product(s). Top by AOV:`);
        const top = [...products]
          .sort((a, b) => (b.aov_cents || b.price_cents || 0) - (a.aov_cents || a.price_cents || 0))
          .slice(0, 3);
        for (const p of top) {
          const price = p.aov_cents || p.price_cents;
          const margin = p.margin_pct;
          lines.push(`    - ${p.name || "(untitled)"}${price ? ` — $${(price / 100).toFixed(0)} AOV` : ""}${margin != null ? ` at ${margin}% margin` : ""}`);
        }
        lines.push("  Frame: the product choice anchors the budget math (margin × AOV = headroom per customer).");
      }
      break;
    }

    case "budget_intent": {
      if (budgetRec) {
        const $ = (c) => (c == null ? "?" : `$${(c / 100).toFixed(0)}`);
        lines.push(`  Recommended daily: ${$(budgetRec.recommended_daily_cents)}`);
        if (budgetRec.recommended_duration_days) {
          lines.push(`  Recommended duration: ${budgetRec.recommended_duration_days} days`);
        }
        if (budgetRec.break_even_cpa_cents != null) {
          lines.push(`  Break-even per customer: ${$(budgetRec.break_even_cpa_cents)} (${budgetRec.aov_cents ? `${$(budgetRec.aov_cents)} AOV × ${budgetRec.margin_pct}% margin` : "from product economics"})`);
        }
        if (budgetRec.projected_cpa_cents != null) {
          lines.push(`  Projected cost per customer at recommended daily: ${$(budgetRec.projected_cpa_cents)}`);
          if (budgetRec.break_even_cpa_cents != null) {
            const profitable = budgetRec.projected_cpa_cents <= budgetRec.break_even_cpa_cents;
            lines.push(`  Profitable at projection: ${profitable ? "yes" : "NO — projected cost > break-even"}`);
          }
        }
        if (budgetRec.precision_tier) {
          lines.push(`  Precision: ${budgetRec.precision_tier} (personalized = use confidently; industry_ballpark = caveat; generic_fallback = soft)`);
        }
        if (budgetRec.aov_source === "product_price") {
          lines.push("  Heads up: AOV fell back to product price (no order-history AOV stored). Worth mentioning in your lead-in.");
        }
      } else {
        lines.push("  No budget recommendation available — frame as 'need to size against your numbers'. Avoid quoting a dollar figure.");
      }
      if (budgetStrategy?.case) {
        lines.push(`  Budget strategy case: ${budgetStrategy.case} (the card handles option presentation; you frame the call).`);
      }
      lines.push("  Frame: name the recommended daily + the reasoning (what it buys in customers/runway/learning), then hand the choice to the card.");
      break;
    }

    case "customer_list_choice": {
      const audiences = contextSnapshot?.meta?.audiences || [];
      const cohort = contextSnapshot?.cohort || null;
      if (audiences.length === 0) {
        lines.push("  No custom audiences uploaded. The only option is cold prospecting.");
      } else {
        lines.push(`  ${audiences.length} custom audience(s) available, plus the cold prospecting option.`);
      }
      if (cohort?.has_repeat_buyers) {
        lines.push("  Repeat-buyer cohort exists — retention against that list converts cheaper than cold but needs match volume.");
      }
      lines.push("  Frame: cold vs. retention is a campaign-shape decision (different budget needs, different angles). Name the trade-off; let the card carry the pick.");
      break;
    }

    case "geo_intent": {
      const defaults = contextSnapshot?.business?.campaign_defaults?.geo;
      if (defaults?.intent) {
        lines.push(`  Saved default geo: ${JSON.stringify(defaults.intent).slice(0, 120)}`);
      } else {
        lines.push("  No saved default geo.");
      }
      const businessAddress = contextSnapshot?.business?.location?.country || null;
      if (businessAddress) lines.push(`  Business country: ${businessAddress}`);
      lines.push("  Frame: regional/local vs. national changes both market size and CPM economics. Name the trade-off; the card handles geo input.");
      break;
    }

    case "pixel_id_choice": {
      const pixels = contextSnapshot?.meta?.pixels || [];
      if (pixels.length === 0) {
        lines.push("  No pixels connected to Meta. This step may be skipped (the card handles the empty case).");
      } else if (pixels.length === 1) {
        lines.push(`  One pixel: ${pixels[0].name || pixels[0].id}. The card will likely auto-pick.`);
      } else {
        lines.push(`  ${pixels.length} pixels available. Frame: pick the one actually firing on checkout — optimizing against a stale pixel burns budget.`);
      }
      break;
    }

    default:
      lines.push(`  (no per-field guidance for ${field} — frame in plain strategist voice)`);
  }

  return lines.join("\n");
}

/**
 * Render the [PRODUCT IN FOCUS] block — the named product the user has
 * locked in. Without this, prose like "Got the snowboard pulled up" is
 * impossible because the [LOCKED IN] block only shows the bare product ID.
 *
 * Mirrors the product details runStrategist injects via its product context
 * block: name, price, AOV, margin, type. Just enough for the LLM to name the
 * product and reason about its economics in the lead-in.
 *
 * Returns empty string when no product is locked in OR when the product isn't
 * found in the catalog (defensive — catalogs can lag working_draft writes).
 */
function renderProductInFocusBlock(workingDraft, contextSnapshot) {
  const choice = workingDraft?.user_inputs?.product_id_choice;
  if (!choice) return "";
  // product_id_choice may be a bare id string OR an object with product_id.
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
 * for grounding. Intentionally terse; the LLM doesn't need the full strategist
 * context dump, just enough to sound like it knows the business.
 */
function renderBusinessContextBlock(contextSnapshot) {
  if (!contextSnapshot?.business) return "";
  const b = contextSnapshot.business;
  const lines = ["[BUSINESS CONTEXT]"];
  if (b.brand_name) lines.push(`  Brand: ${b.brand_name}`);
  if (b.industry) lines.push(`  Industry: ${b.industry}`);
  if (b.location?.country) lines.push(`  Country: ${b.location.country}`);
  if (b.profit_margin_percent != null) {
    lines.push(`  Default margin: ${b.profit_margin_percent}%`);
  }
  if (b.products?.length) lines.push(`  Catalog size: ${b.products.length} product(s)`);
  // Saved geo default — surfaces "US-only", "California + Texas" etc. so the
  // opener can name the targeting even when no specific product is locked in.
  const geoDefault = b.campaign_defaults?.geo;
  if (geoDefault?.intent) {
    const geoSummary = summarizeValue(geoDefault.intent);
    lines.push(`  Default geo: ${geoSummary}`);
  }
  return lines.length === 1 ? "" : lines.join("\n");
}

/**
 * Compact, LLM-readable summary of a user_inputs value. Strings pass through,
 * objects get JSON-stringified with a length cap, numbers/booleans get
 * stringified. Keeps the prompt scannable.
 */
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
