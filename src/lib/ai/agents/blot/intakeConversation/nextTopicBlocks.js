/**
 * Shared [NEXT TOPIC] block builders.
 *
 * Extracted from intakeConversation/systemPrompt.js so the SAME budget-step
 * mandate (sections + bullets + math + learning-phase reasoning + stated-
 * budget evaluation) reaches the LLM regardless of which path is active:
 *
 *   - runIntakeTurn (intake-submit gather, plan-start, plan-resume) — reads
 *     these via intakeConversation/systemPrompt.js as before.
 *   - runBlot (free-form chat that lands at an intake card) — reads these
 *     via blot/systemPrompt.js's [NEXT TOPIC] conditional block.
 *
 * Before this module, the free-form chat path had its own conflicting
 * "default to prose, bullets are rare" mandate baked into requestIntakeCard's
 * chat_reasoning tool description. Founders saw structured math on the
 * intake-submit path and flowing prose on the free-form path. Single source
 * of truth here.
 *
 * Pure module — no I/O. Caller passes the data; the builder returns text.
 */

import { INTAKE_FIELDS } from "../stateHelpers";

const CARD_TYPE_LABELS = {
  product_pricing: "Pricing",
  sub_niche: "Sub-niche",
  catalog: "Catalog",
  lead_value: "Lead value",
};

export function resolveFieldLabel(field) {
  if (!field) return field;
  if (INTAKE_FIELDS[field]) return INTAKE_FIELDS[field].label;
  return CARD_TYPE_LABELS[field] || field;
}

/**
 * Render the [NEXT TOPIC] block — the strategic context the LLM needs to
 * frame the next field. Per-field because each topic has different facts.
 *
 * Each case carries:
 *   - The data (numbers, options, sources) the model needs
 *   - A short "What to cover" paragraph: what to teach if anything, what to
 *     hold for later, what the stakes of this turn are
 *
 * No voice examples — those teach the model to template. No shape prescription
 * ("first ack, then math, then ask") — same reason. The model has the data
 * and the principle; let it write.
 *
 * The budget_intent case IS structured (sections + bullets) — math is dense
 * and scanning beats reading. That structure is the single source of truth
 * for the budget step regardless of entry path.
 */
export function renderNextTopicBlock(field, { workingDraft, contextSnapshot, budgetRec, budgetStrategy }) {
  const label = resolveFieldLabel(field);
  const lines = [`[NEXT TOPIC: ${label}]`];

  switch (field) {
    case "product_id_choice": {
      const products = contextSnapshot?.business?.products || [];
      if (products.length === 0) {
        lines.push("  No products in the catalog yet.");
        lines.push("");
        lines.push("  What to cover: we can't size anything without a product. Tell them they need to pick one to anchor the rest. Low-stakes turn — short.");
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
        lines.push("");
        lines.push("  What to cover: ask which product to run first. Low-stakes turn — short. Offer to recommend one if they sound unsure or there's an obvious leader (highest AOV × margin). Don't preview margin math or budget reasoning yet. That's the budget turn.");
      }
      break;
    }

    case "lead_value": {
      const biz = contextSnapshot?.business || {};
      if (biz.name) lines.push(`  Business: ${biz.name}`);
      if (biz.industry) lines.push(`  Industry: ${biz.industry}`);
      lines.push("  No product catalog — this is a lead-gen / service campaign (the goal is leads or booked customers, not online product sales).");
      lines.push("");
      lines.push("  What to cover: medium-stakes turn, CONVERSATIONAL — there is NO card. This is the lead-gen equivalent of the product-economics step: instead of a product's price + margin, you need what a CUSTOMER is worth so you can target a cost per lead they can afford.");
      lines.push("");
      lines.push("  First, confirm the read naturally — something like \"looks like you're running this to bring in leads/clients, not to sell a product online, so I'll plan it as a lead campaign.\" Keep it light; don't make them fill a form to agree.");
      lines.push("");
      lines.push("  Then ask, in plain language, for the three numbers that set the cost-per-lead target:");
      lines.push("    - Average value of a closed customer or deal (e.g. a $3,000 engagement, a $200 booking).");
      lines.push("    - Roughly what share of leads turn into paying customers (the close rate). A lead is worth deal value × close rate — explain that briefly so they see why you're asking both.");
      lines.push("    - The margin on that revenue, so you know what's actually left to spend on acquiring each one.");
      lines.push("");
      lines.push("  Ask warmly and conversationally — they'll answer in chat (no card to fill). It's fine to take partial answers across a couple turns. If they genuinely don't know the close rate yet, say you'll start volume-first and tighten the target once real numbers come in — don't block them on a number they don't have.");
      lines.push("");
      lines.push("  No invented figures. Don't quote a cost-per-lead target until they've given you the inputs.");
      break;
    }

    case "product_pricing": {
      const productId = workingDraft?.user_inputs?.product_id_choice;
      const products = contextSnapshot?.business?.products || [];
      const productIdString =
        typeof productId === "string" ? productId : productId?.product_id || productId?.id || null;
      const product = productIdString
        ? products.find((p) => p?.id === productIdString || p?.shopify_product_id === productIdString)
        : null;
      if (product) {
        lines.push(`  Product: ${product.name || "(untitled)"}`);
        if (product.price_cents != null) lines.push(`  Price on file: $${(product.price_cents / 100).toFixed(0)}`);
        if (product.aov_cents != null) lines.push(`  AOV on file: $${(product.aov_cents / 100).toFixed(0)}`);
        if (product.margin_pct != null) lines.push(`  Margin on file: ${product.margin_pct}%`);
        if (product.product_type) lines.push(`  Type on file: ${product.product_type}`);
      } else {
        lines.push("  (No product details available for the chosen product_id.)");
      }
      lines.push("");
      lines.push("  What to cover: the card asks them to confirm five product economics fields (URL, price, AOV, margin, type). Medium-stakes turn — the budget recommendation on the next turn lives or dies on these numbers.");
      lines.push("");
      lines.push("  Anchor the reason you're asking briefly (\"so I can size the budget against real margin\"). That answers the unspoken \"why are you asking me this?\"");
      lines.push("");
      lines.push("  AOV is the field most users don't know off the top of their head, and it's the one most worth teaching. AOV (average order value) is the average basket TOTAL when this product converts, NOT the sticker price. A $100 snowboard sold with a $40 wax kit averages around $140. Bundles, accessory cross-sells, frequently-bought-together upsells, and multi-pack discounts all push AOV above the listed price — and a higher AOV directly raises what you can afford to spend per customer. Teach this ONLY when the product has obvious pair potential (snowboard + wax, apparel + care kit, software + onboarding). Skip the teaching when AOV will obviously equal sticker (single-item digital download, one-off service, gift card). Don't force it.");
      lines.push("");
      lines.push("  It's OK to leave AOV blank — the conservative fallback is to use sticker price as AOV, which under-counts cross-sell but stays honest about what we know. Note this in passing when relevant.");
      lines.push("");
      lines.push("  Don't break down break-even or per-customer math here. That's the budget turn.");
      break;
    }

    case "budget_intent": {
      const draftBudget = workingDraft?.user_inputs?.budget_intent || null;
      const statedAmountCents =
        draftBudget && !draftBudget.confirmed_at && Number.isFinite(draftBudget.amount_cents) && draftBudget.amount_cents > 0
          ? draftBudget.amount_cents
          : null;
      const statedPeriod = statedAmountCents != null ? draftBudget?.period || "daily" : null;

      if (budgetRec) {
        const $ = (c) => (c == null ? "?" : `$${(c / 100).toFixed(0)}`);
        lines.push(`  Recommended daily ad spend: ${$(budgetRec.recommended_daily_cents)}/day`);
        if (budgetRec.break_even_cpa_cents != null) {
          lines.push(`  Break-even cost per customer: ${$(budgetRec.break_even_cpa_cents)} (= ${budgetRec.aov_cents ? `${$(budgetRec.aov_cents)} average order value × ${budgetRec.margin_pct}% product margin` : "from product economics"})`);
        }
        if (budgetRec.target_cpa_cents != null) {
          lines.push(`  Target cost per customer (with 30% profit buffer): ${$(budgetRec.target_cpa_cents)}`);
        }
        if (budgetRec.projected_cpa_cents != null) {
          lines.push(`  Projected cost to acquire a customer at recommended daily: ${$(budgetRec.projected_cpa_cents)}`);
          const range = budgetRec.projected_cpa_range_cents;
          if (range && range.low != null && range.high != null) {
            lines.push(`  Projected cost-per-customer range: ${$(range.low)} to ${$(range.high)}`);
          }
          if (budgetRec.break_even_cpa_cents != null) {
            const profitable = budgetRec.projected_cpa_cents <= budgetRec.break_even_cpa_cents;
            lines.push(`  Profitable at projection: ${profitable ? "yes" : "NO — projected cost to acquire > break-even cost per customer"}`);
          }
        }
        // Funnel ranges that fed the projection. Surfacing CPM / CTR / CVR
        // bands lets the LLM open with the inputs ("here's what brands like
        // yours see") instead of the conclusion ("the daily is $X") — gives
        // the founder a way to sanity-check the recommendation.
        const fe = budgetRec.funnel_estimate;
        if (fe && !fe.declined && fe.cpm_cents && fe.ctr_pct && fe.cvr_pct) {
          const cpmLow = $(fe.cpm_cents.low);
          const cpmHigh = $(fe.cpm_cents.high);
          const ctrLow = fe.ctr_pct.low?.toFixed(2);
          const ctrHigh = fe.ctr_pct.high?.toFixed(2);
          const cvrLow = fe.cvr_pct.low?.toFixed(2);
          const cvrHigh = fe.cvr_pct.high?.toFixed(2);
          lines.push(`  Funnel ranges (what fed the projection):`);
          lines.push(`    CPM: ${cpmLow}–${cpmHigh} (cost to show your ad to 1,000 people)`);
          lines.push(`    CTR: ${ctrLow}%–${ctrHigh}% (share of viewers who click)`);
          lines.push(`    CVR: ${cvrLow}%–${cvrHigh}% (share of clickers who buy)`);
        }
        if (budgetRec.projected_source) {
          lines.push(`  Source for the projection: ${budgetRec.projected_source}`);
          lines.push(`  How to cite this casually: ${casualSourcePhrase(budgetRec.projected_source, contextSnapshot?.business?.industry)}`);
        }
        if (budgetRec.projected_confidence) {
          lines.push(`  Confidence: ${budgetRec.projected_confidence}`);
        }
        if (budgetRec.aov_source === "product_price") {
          lines.push("  Heads up: AOV fell back to product price (no order-history AOV stored). Worth a passing mention so they know the AOV figure is conservative.");
        }
      } else {
        lines.push("  No budget recommendation available. Don't quote a dollar figure.");
      }
      if (budgetStrategy?.case) {
        lines.push(`  Budget strategy case: ${budgetStrategy.case} (present the trade-off in your prose).`);
      }
      if (statedAmountCents != null) {
        const $ = (c) => `$${(c / 100).toFixed(0)}`;
        lines.push(`  User-stated budget (mentioned in chat, not yet confirmed): ${$(statedAmountCents)}/${statedPeriod}`);
      }
      lines.push("");
      lines.push("  What to cover: this is the highest-stakes turn in the intake. The user needs to see WHERE the recommended number came from, the math in their dollars, how confident you are and why, and how to react.");
      lines.push("");
      // Structured shape — sections + bullets. Plain prose buries the math
      // on this turn; the founder needs to scan the numbers in seconds, not
      // read four paragraphs to find them.
      lines.push("  STRUCTURE THIS TURN AS SECTIONS + BULLETS, NOT FLOWING PROSE. The math is dense; scanning beats reading. Use the shape below — adapt labels but keep the bones. Skip a section when the underlying data is missing (e.g. no funnel ranges → skip the Benchmarks block; user already stated a higher daily → skip the Why-this-floor block).");
      lines.push("");
      lines.push("    **Daily: $X/day for N days**");
      lines.push("");
      lines.push("    **Benchmarks (what brands like yours see)**");
      lines.push("    - CPM: $X–$Y (cost to show your ad to 1,000 people)");
      lines.push("    - CTR: X.X%–Y.Y% (share of viewers who click)");
      lines.push("    - CVR: X.X%–Y.Y% (share of clickers who buy)");
      lines.push("");
      lines.push("    **The numbers**");
      lines.push("    - Break-even cost per customer: $X (= $Y average order value × Z% product margin)");
      lines.push("    - Projected cost to acquire a customer: $X (at the daily above)");
      lines.push("    - Cushion or shortfall: $X in margin per sale (cushion if projected < break-even, shortfall if not)");
      lines.push("");
      lines.push("    **Why $X/day in ad spend** (only when the recommended daily IS the math floor — skip if the user already named a higher daily)");
      lines.push("    - Plain language only. Meta needs roughly 50 sales a week before it figures out who your buyer is. At $X projected cost to acquire a customer, $X × 50 ÷ 7 lands at the daily ad spend.");
      lines.push("");
      lines.push("    Closing line: source attribution + confidence + invite them to confirm a daily or name their own. One sentence, not its own section. Budget is CONVERSATIONAL — there is no card; when they agree on a number, that's your cue to lock it in with set_budget.");
      lines.push("");
      lines.push("  Use bold for the daily figure and for each section header. Use markdown bullets (-) for the section contents. Don't add a Sources block at the bottom — the closing line carries attribution. Don't introduce the structure (\"here's how the math breaks down\") — just go.");
      lines.push("");
      lines.push("  AOV LABELING — AOV is the average order value (basket total), NOT the price of one unit. Do NOT render AOV as \"$X/[product name]\", \"$X per snowboard\", \"$X per unit\", or any per-item shorthand — that's wrong because AOV can be higher than a single unit's price when baskets include bundles, upsells, or multiple items. Render it as \"$X average order value\" or \"$X AOV\". The only time AOV equals the sale price is when the AOV cascade fell back to product price (flagged in the data block above as `AOV fell back to product price`); even then, call it \"sale price\" not \"$X/[product]\".");
      lines.push("");
      lines.push("  Cite the source casually in the closing line. If the projection came from calibrated past data, say \"based on your own past campaigns\". If from past_ad_sets, \"from what your recent ad sets are doing\". If from funnel_estimator, \"based on what I see from similar [industry] brands on Meta\" — use the casual industry phrase, not the formal benchmark vendor names. If from generic_fallback, be honest: \"this is a rough first read until we have your own data\".");
      lines.push("");
      lines.push("  Confidence matters. Low confidence (funnel_estimator without sample, generic fallback) → explicitly say the number gets sharper once their own data lands. Put this in the closing line. Don't bury it — trust comes from owning the uncertainty.");
      lines.push("");
      if (statedAmountCents != null && budgetRec) {
        lines.push("  THEY ALREADY STATED A BUDGET. Lead by acknowledging their number, then evaluate it against the math. If their stated number is tight (projected cost above break-even, or daily below learning-phase floor), advise raising with one grounded reason. If their number is solid, endorse it. Don't ignore their number and quote the recommended daily cold — that reads like you weren't listening. The Daily header can read **Daily: their-number/day** if you endorse it, or **Daily: $X/day (up from their-number)** if you're recommending a lift.");
      } else if (budgetRec) {
        lines.push("  Quote the recommended daily upfront in the bold Daily header so they have a real number to react to before they pick. Recommendation is information, not a gate — they can run whatever they want. When they agree on a number, lock it in with set_budget.");
      } else {
        lines.push("  No recommendation available yet (economics or upstream intent dimensions incomplete). Skip the structured sections and just ask what their daily budget is and how long they want to run, in one short paragraph. Mention briefly you can recommend a number once the gap fills.");
      }
      lines.push("");
      lines.push("  Hold deeper mechanics (frequency caps, bid strategy, attribution windows) unless the user asks. The recommendation + benchmark ranges + math + why-floor + sourced reason + how-confident + ask is the right surface for this turn.");
      break;
    }

    case "customer_list_choice": {
      const audiences = contextSnapshot?.meta?.audiences || [];
      const cohort = contextSnapshot?.cohort || null;
      const shopifyConnected = !!contextSnapshot?.business?.shopify_connected;
      if (audiences.length === 0) {
        lines.push("  No custom audiences uploaded yet.");
        if (shopifyConnected) {
          lines.push("  Shopify is connected — a customer list can be synced from there.");
        }
      } else {
        lines.push(`  ${audiences.length} custom audience(s) available, plus the cold prospecting option.`);
      }
      if (cohort?.has_repeat_buyers) {
        lines.push("  Repeat-buyer cohort exists — retention against that list converts cheaper than cold but needs match volume.");
      }
      lines.push("");
      if (audiences.length === 0) {
        lines.push(
          "  What to cover: medium-stakes turn. No audience on file. Briefly teach what an uploaded list unlocks — past-buyer exclusion (don't pay to re-acquire existing customers), lookalike seeding (Meta finds people who behave like your buyers), and retention (cheaper ads to people who already converted). Mention the upload paths" +
            (shopifyConnected ? " (CSV upload or the connected Shopify list)" : " (CSV upload or connect Shopify if they have one)") +
            ". Cold prospecting is still a real choice for a first run."
        );
      } else {
        lines.push("  What to cover: medium-stakes turn. Briefly name what a non-cold list unlocks (past-buyer exclusion, lookalike seeding, retention) so they choose with eyes open. Offer to walk through audience structure if they want help.");
      }
      break;
    }

    case "geo_intent": {
      const defaults = contextSnapshot?.business?.campaign_defaults?.geo;
      const hasSavedGeo = !!defaults?.intent;
      const business = contextSnapshot?.business || {};
      const businessCountry = business?.location?.country || null;
      const industry = business?.industry || null;
      if (hasSavedGeo) {
        lines.push(`  Saved default geo: ${JSON.stringify(defaults.intent).slice(0, 120)}`);
      } else {
        lines.push("  No saved default geo.");
      }
      if (businessCountry) lines.push(`  Business country: ${businessCountry}`);
      if (industry) lines.push(`  Industry: ${industry}`);
      lines.push("");
      if (hasSavedGeo) {
        lines.push("  What to cover: low-stakes turn. A default geo is on file. Briefly confirm and hand to the card. Don't justify regional vs national choices or talk CPM economics — that decision was already made.");
      } else {
        lines.push("  What to cover: medium-stakes turn. No default geo. Use the industry + country to recommend a scope with one short grounded reason. Local-service trades (plumber, lawyer, dentist, contractor, mover, salon) → recommend a local radius around their address. E-commerce with physical shipping → recommend their home country first, expand only if the brand explicitly ships wider. Digital products or services → home country or English-speaking markets. Lead with the recommendation and the reason in plain language, then hand to the card so they can override.");
      }
      break;
    }

    case "pixel_id_choice": {
      const pixels = contextSnapshot?.meta?.pixels || [];
      if (pixels.length === 0) {
        lines.push("  No pixels connected to Meta. This step may be skipped (the card handles the empty case).");
        lines.push("");
        lines.push("  What to cover: low-stakes turn. No pixels available, card handles the empty case. Short ack.");
      } else if (pixels.length === 1) {
        lines.push(`  One pixel: ${pixels[0].name || pixels[0].id}. The card will likely auto-pick.`);
        lines.push("");
        lines.push("  What to cover: low-stakes turn. One pixel, easy. One short sentence noting you'll optimize against it, hand to the card.");
      } else {
        lines.push(`  ${pixels.length} pixels available.`);
        lines.push("");
        lines.push("  What to cover: medium-stakes turn. Multiple pixels. Name the choice they have to make (pick the one firing on checkout). Offer help if they're not sure which is which.");
      }
      break;
    }

    case "sub_niche": {
      const industry = contextSnapshot?.business?.industry;
      if (industry) lines.push(`  Industry: ${industry}`);
      lines.push("");
      lines.push("  What to cover: their industry triggers Meta's Special Ad Category requirement (regulated categories like finance, employment, housing). One sentence on what to pick. The card lists the options. Offer help if the categories are unclear.");
      break;
    }

    default:
      lines.push(`  (no per-field guidance for ${field} — write one short strategist sentence reacting to the moment, then hand to the card)`);
  }

  return lines.join("\n");
}

/**
 * Translate the internal projected_source label into a warm phrase the LLM
 * can drop into prose without sounding like a database row. The formal
 * benchmark citations (Revealbot, WordStream, etc.) belong in the Sources
 * line per BLOT_VOICE — the intake conversation runs casual.
 */
export function casualSourcePhrase(projectedSource, industry) {
  const ind = industry ? industry.toLowerCase() : "this category";
  switch (projectedSource) {
    case "layer_0_product_learnings":
      return `"from what we've learned running similar products"`;
    case "calibrated_past_campaigns":
      return `"based on your own past campaigns"`;
    case "relevance_matched_funnel":
    case "relevance_matched_partial":
      return `"from what your recent ad sets are telling me"`;
    case "layer_2_blot_network":
      return `"from what we're seeing across similar Blot campaigns"`;
    case "funnel_estimator_sourced":
    case "funnel_estimator_grounded":
      return `"based on what I see from similar ${ind} brands on Meta"`;
    case "benchmarks_funnel":
    case "benchmarks_published_cpa":
      return `"from broader ${ind} benchmarks on Meta"`;
    default:
      return `"a rough first read — the number gets sharper once we have your own data running"`;
  }
}
