/**
 * Helpers shared between the conversational LLM runner (`runStrategist`) and
 * the deterministic synthetic-trigger handler (`runSyntheticTrigger`).
 *
 * These were originally local to runStrategist.js. They contain no LLM logic
 * — pure data transformations, DB writes, and review-card-data assembly —
 * so both paths can compose them safely.
 *
 * Extraction reason: the synthetic-trigger handler emits the same SSE shapes
 * and persists the same message metadata as the LLM runner, but skips the
 * conversational stream entirely. Sharing helpers avoids the drift trap
 * where the two paths could disagree on what a review card looks like or
 * how a card request is enriched.
 */

import { roundDailyForDisplayCents } from "@/lib/utils/budget";
import { composePrefilledFromWorkingDraft } from "./composePrefilled";
import { createProposePlanDocumentTool } from "@/lib/ai/tools/proposePlanDocument";

/**
 * Persist the in-memory `working_draft` to conversations.metadata, preserving
 * other top-level metadata keys. Throws on write failure so callers see the
 * error rather than silently losing state.
 *
 * Race note: callers should always read fresh metadata before calling this
 * if they have to coexist with concurrent intake-submit / update_* writes.
 * Both paths in this file do — see runStrategist.js end-of-turn block and
 * runSyntheticTrigger's persistence step.
 */
export async function persistWorkingDraft(supabase, conversationId, userId, baseMeta, draft) {
  const meta = { ...(baseMeta || {}), working_draft: draft };
  const { error } = await supabase
    .from("conversations")
    .update({ metadata: meta })
    .eq("id", conversationId)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

/**
 * Clear `audience` from business_profiles.campaign_defaults when the saved
 * default audience is in a terminal-dead state (too_small / failed / deleted).
 *
 * Used by the first-turn seed logic in both runStrategist and
 * runSyntheticTrigger when the saved-default audience is no longer usable.
 *
 * Re-reads campaign_defaults from the DB before writing — currentDefaults
 * came from the strategist context_snapshot which may be cache-served and
 * up to an hour stale, and a parallel write (e.g. user updating a different
 * default in another tab) shouldn't get clobbered by this fire-and-forget
 * cleanup.
 *
 * Does NOT bust the business_location cache — the cleanup is fire-and-forget
 * and the next strategist turn that hits a fresh load will pick up the change
 * naturally. Busting from a non-awaited path can race with the cache write.
 */
export async function clearAudienceDefault({ supabase, userId }) {
  const { data: bp, error: readErr } = await supabase
    .from("business_profiles")
    .select("campaign_defaults")
    .eq("user_id", userId)
    .maybeSingle();
  if (readErr || !bp) return;
  const existing = (bp.campaign_defaults && typeof bp.campaign_defaults === "object")
    ? bp.campaign_defaults : {};
  if (!existing.audience) return;  // nothing to clear
  const { audience, ...rest } = existing;
  await supabase
    .from("business_profiles")
    .update({ campaign_defaults: rest })
    .eq("user_id", userId);
}

/**
 * Compose the deterministic profitability response when projected CPA exceeds
 * break-even and we need to surface the warning in plain text.
 *
 * Two callers:
 *   1. runStrategist's empty-response recovery (when the LLM produces no chat
 *      text on a profitable=false turn — legacy safety net).
 *   2. runSyntheticTrigger's warnings_review preamble (the deterministic
 *      replacement for the LLM articulation on synthetic-trigger turns).
 *
 * Output shape:
 *   Para 1: bold profitability lead — projected vs break-even, loss/sale.
 *   Para 2: three markdown bullets framed as considerations (raise AOV /
 *           raise margin / pick product), with concrete targets computed
 *           from rec and catalog alternatives when available.
 *   Para 3: soft return question — "push through or fix one of these first?"
 *
 * Pure function. No I/O, no LLM.
 */
export function composeProfitabilityResponse({ rec, product, products }) {
  const $ = (c) => c == null ? "?" : `$${(c / 100).toFixed(0)}`;
  const projected = rec.projected_cpa_cents;
  const breakEven = rec.break_even_cpa_cents;
  const aov = rec.aov_cents;
  const margin = rec.margin_pct;
  const lossCents = projected - breakEven;

  // Computed targets — the AOV that closes the gap (projected ÷ margin %),
  // and the margin that closes it (projected ÷ AOV × 100).
  const targetAovCents = margin > 0 ? Math.round((projected * 100) / margin) : null;
  const targetMarginPct = aov > 0 ? Math.round((projected / aov) * 100) : null;

  // Find product alternatives from THIS user's catalog with stronger
  // economics. Prefer products with margin > current margin OR aov > current
  // aov. Skip the chosen product, gift cards, archived/hidden SKUs.
  const alternatives = (products || [])
    .filter((p) => {
      if (!p || p.id === product?.id) return false;
      const name = (p.name || "").toLowerCase();
      if (name.includes("gift card") || name.includes("archived") || name.includes("hidden") || name.includes("draft")) return false;
      const pAov = p.aov_cents || p.price_cents || 0;
      const pMargin = p.margin_pct || 0;
      return (pMargin > margin) || (pAov > aov);
    })
    .sort((a, b) => {
      const aScore = (a.margin_pct || 0) * 1000 + (a.aov_cents || a.price_cents || 0);
      const bScore = (b.margin_pct || 0) * 1000 + (b.aov_cents || b.price_cents || 0);
      return bScore - aScore;
    })
    .slice(0, 2);

  // Bundle suggestion — pick a product different from chosen one to bundle
  // with. Prefer accessory-type SKUs (wax, gift cards excluded). For sports,
  // 'wax' is a natural accessory; otherwise just pick the next sibling.
  const bundleCandidate = (products || []).find((p) => {
    if (!p || p.id === product?.id) return false;
    const name = (p.name || "").toLowerCase();
    if (name.includes("gift card") || name.includes("archived") || name.includes("hidden")) return false;
    return name.includes("wax") || name.includes("accessory") || name.includes("kit");
  }) || alternatives[0] || null;

  const bundleHint = bundleCandidate
    ? `bundle this with ${bundleCandidate.name}`
    : "bundle with a complementary accessory or 2-pack discount";

  const altNames = alternatives.length
    ? alternatives.map((p) => p.name).join(" or ")
    : "other SKUs in your catalog that may have stronger unit economics";

  const lines = [];
  lines.push(`**Heads up** — projected **${$(projected)} per customer** vs your **${$(breakEven)} break-even**, so we'd lose roughly **${$(lossCents)} per sale** at these rates (${$(aov)} average order at ${margin}% margin).`);
  lines.push("");
  lines.push("Three things worth knowing before you commit:");
  lines.push("");
  lines.push(`- **Raise the average order to ${targetAovCents ? $(targetAovCents) + "+" : "close the gap"}** — ${bundleHint}; offer a checkout upsell; introduce a tune-up or service add-on.`);
  lines.push(`- **Raise the margin to ~${targetMarginPct ?? "?"}%** — renegotiate supplier costs; consider drop-shipping a higher-margin variant; check if there's a private-label option.`);
  lines.push(`- **Pick a different product** — your catalog has ${altNames}, which may pencil out better.`);
  lines.push("");
  lines.push("Want to push through anyway, or fix one of these first?");

  return lines.join("\n");
}

/**
 * Compose deterministic budget + schedule prose for the synthetic-trigger
 * preamble when the next intake card is budget_schedule.
 *
 * Why this exists: the synthetic-trigger handler skips the LLM, so the
 * "lead with the call, show the math, explain the schedule" beat the LLM
 * normally writes never fires on intake-submit turns. Without it, the user
 * sees a 46-character preamble and a card with no reasoning above it.
 *
 * The output mirrors the LLM's Go-path chat_reasoning shape one-for-one:
 *   1. Bold call (daily + duration + product)
 *   2. Math beat with NAMED sources (cited publishers from funnel_estimate)
 *   3. Funnel-range explanation (CPM / click rate / buy rate ranges +
 *      why the projection spans a range)
 *   4. [[FUNNEL_CARD]] marker for the visual
 *   5. Schedule sub-head + three checkpoints (kill / refresh / scale)
 *   6. Card hand-off
 *
 * Profitability framing is intentionally OUT — that surfaces in
 * warnings_review AFTER the user picks a budget.
 *
 * Returns null if either rec or strategy is missing the fields we need.
 */
export function composeBudgetScheduleResponse({ rec, strategy, productName }) {
  if (!rec || !strategy) return null;
  const projectedCpa = rec.projected_cpa_cents;
  const recommendedDaily = rec.recommended_daily_cents;
  const duration = strategy.recommended_duration_days || 7;
  if (projectedCpa == null || recommendedDaily == null) return null;

  // All dollar values render as whole dollars. Daily uses the same helper
  // as the card prefill (src/lib/utils/budget.js) so chat and card always
  // show the same recommended number.
  const $ = (c) => c == null ? "?" : `$${Math.round(c / 100).toLocaleString()}`;
  const $daily = (c) => {
    const rounded = roundDailyForDisplayCents(c);
    return rounded == null ? "?" : `$${Math.round(rounded / 100).toLocaleString()}`;
  };

  // CPM in cents → dollars (range stays as integers).
  const cpmDollars = (cents) => `$${Math.round(cents / 100)}`;
  // CTR/CVR percent points → "0.6%" / "1.9%" format (1 decimal, no trailing 0s).
  const pct = (n) => `${n % 1 === 0 ? n.toFixed(0) : n.toFixed(1)}%`;

  const productPhrase = productName ? ` to test **${productName}**` : "";

  const fe = rec.funnel_estimate;
  const hasFunnelData = !!(fe?.cpm_cents && fe?.ctr_pct && fe?.cvr_pct && !fe?.declined);

  // Extract a tight, citation-style source phrase ("Revealbot and WordStream
  // 2025 benchmarks") from the per-metric sources arrays. Dedupes publishers
  // across CPM/CTR/CVR; strips boilerplate ("Meta Ads Benchmark Report",
  // "State of DTC", etc.) so the result reads like a citation, not a URL.
  const sourcePhrase = (() => {
    if (rec.projected_source === "calibrated_meta_history") {
      return "calibrated from your past Meta campaigns";
    }
    if (rec.projected_source === "relevance_matched_funnel") {
      return "based on past Meta ad sets that match this campaign";
    }
    // Funnel-estimator path: pull from the actual sources in fe.*.sources.
    if (!hasFunnelData) return "from industry benchmarks for your category";
    const collected = [];
    for (const metric of [fe.cpm_cents, fe.ctr_pct, fe.cvr_pct]) {
      for (const s of metric?.sources || []) {
        // Each source is {name, year}. Pull a clean publisher token from the
        // name — first 1-2 words before "Meta", "State", "Industry",
        // "Benchmark", "Report", etc.
        const publisher = (s.name || "")
          .replace(/Meta Ads.*$|State of.*$|Industry Benchmarks.*$|Benchmark.*$|Report.*$|Trends.*$|Commerce.*$/i, "")
          .trim()
          .replace(/[,\s]+$/, "");
        if (publisher) collected.push({ publisher, year: s.year });
      }
    }
    // Dedupe by publisher (keep first year seen).
    const seen = new Set();
    const unique = [];
    for (const c of collected) {
      if (seen.has(c.publisher)) continue;
      seen.add(c.publisher);
      unique.push(c);
      if (unique.length >= 2) break;  // Cap at 2 publishers per the citation rule.
    }
    if (unique.length === 0) return "from industry benchmarks for your category";
    const year = unique[0].year;
    const phrase = unique.length === 1
      ? `sourced from ${unique[0].publisher} ${year} benchmarks`
      : `sourced from ${unique[0].publisher} and ${unique[1].publisher} ${year} benchmarks`;
    return phrase;
  })();

  const lines = [];
  // ── Beat 1: bold call ─────────────────────────────────────────────────
  lines.push(`Recommended **${$daily(recommendedDaily)}/day for ${duration} days**${productPhrase}.`);
  lines.push("");

  // ── Beat 2: math + sources ────────────────────────────────────────────
  // All dollar values round to the nearest whole dollar — math adds up
  // because both sides of the equation round the same way.
  lines.push(`Meta needs **50 paying customers in the first ${duration} days** to learn who buys and start optimizing delivery. The math: at a projected **${$(projectedCpa)} per customer** (${sourcePhrase}), that's ${$(projectedCpa)} × 50 ÷ ${duration} = **${$daily(recommendedDaily)}/day**.`);

  // ── Beat 3: funnel ranges (why the projection spans a range) ─────────
  if (hasFunnelData) {
    const cpmLo = cpmDollars(fe.cpm_cents.low);
    const cpmHi = cpmDollars(fe.cpm_cents.high);
    const ctrLo = pct(fe.ctr_pct.low);
    const ctrHi = pct(fe.ctr_pct.high);
    const cvrLo = pct(fe.cvr_pct.low);
    const cvrHi = pct(fe.cvr_pct.high);
    lines.push("");
    lines.push(`Industry ranges for the funnel inputs below — CPM ${cpmLo}–${cpmHi} per thousand views, click rate ${ctrLo}–${ctrHi}, buy rate ${cvrLo}–${cvrHi} — which is why the projected cost per customer spans a range rather than a single number.`);
    lines.push("");
    lines.push("[[FUNNEL_CARD]]");
  }

  // ── Beat 4: duration recommendation + strategist's reasoning ─────────
  // Replaces the old "3 checkpoint bullets" list. Kill/refresh/scale
  // mechanics still happen automatically when the campaign runs (read
  // from budgetStrategy by the executor) — they don't need to be exposed
  // as up-front bullets. Founder gets a strategist's WHY for the duration,
  // not a checklist.
  lines.push("");
  lines.push(`**Why ${duration} days:** Meta's algorithm needs to see roughly 50 paying customers before it can reliably find more — that's the "learning phase" threshold. At your projected ${$(projectedCpa)} per customer, ${$daily(recommendedDaily)}/day for ${duration} days hits that threshold without stretching the budget thin. Shorter than a week and you're calling it on partial data; longer and you're spending into noise once the signal is clear.`);
  lines.push("");
  lines.push(`By mid-week you'll have a read on whether this is converting. If cost per customer is tracking under projection, I scale the daily up. If it's running expensive or volume is thin, I stop the campaign before more budget burns. Either way, you have a definitive answer in a week — not a quarter.`);
  lines.push("");
  lines.push("The card below lets you confirm the daily and duration — or adjust if your budget runs differently.");

  return lines.join("\n");
}

/**
 * Build the funnel_card metadata payload that powers StrategistFunnelCard
 * on the frontend. Visualizes the build-up from CPM → CTR → CVR →
 * cost-per-customer using the funnel estimator's sourced ranges.
 *
 * Returns null when the budget recommendation didn't fire the funnel
 * estimator (calibrated past data path, blocked verdict, or declined
 * estimator) — in those cases there's no funnel data to display.
 *
 * Shape matches StrategistFunnelCard's props:
 *   cpm_low, cpm_high   (dollars)
 *   ctr_low, ctr_high   (percent points)
 *   cvr_low, cvr_high   (percent points)
 *   cpa_low, cpa_high   (dollars — projected_cpa_range_cents converted)
 *   cpa_sized           (dollars — the value Blot sized the budget against)
 *   context_note        (line under the card title)
 *
 * Called by both runStrategist (LLM path) and runSyntheticTrigger
 * (deterministic path) — same payload structure for both so the card
 * renders identically regardless of how the budget_schedule surfaced.
 */
export function buildFunnelCardPayload(budgetRec) {
  const fe = budgetRec?.funnel_estimate;
  if (!fe || fe.declined) return null;
  if (!fe.cpm_cents || !fe.ctr_pct || !fe.cvr_pct) return null;
  const range = budgetRec.projected_cpa_range_cents;
  return {
    cpm_low: fe.cpm_cents.low / 100,
    cpm_high: fe.cpm_cents.high / 100,
    ctr_low: fe.ctr_pct.low,
    ctr_high: fe.ctr_pct.high,
    cvr_low: fe.cvr_pct.low,
    cvr_high: fe.cvr_pct.high,
    cpa_low: range?.low != null ? range.low / 100 : null,
    cpa_high: range?.high != null ? range.high / 100 : null,
    cpa_sized: budgetRec.projected_cpa_cents != null ? budgetRec.projected_cpa_cents / 100 : null,
    context_note: "Industry benchmarks for your product and timing",
  };
}

/**
 * Resolve prefill data per card_type so the wrapper renders without
 * follow-up fetches. Card-type-specific:
 *   - product_pick: full product list (handled inside the card via SWR)
 *   - product_pricing: chosen product + brand_kit fallback
 *   - budget_schedule: chosen product + recommended_daily_cents (from
 *     blot_decisions.target_cpa_cents × 50 events) + objective + industry
 *   - meta_pixel: current pixel_id_choice if any
 *   - geo: current geo_intent if any
 *   - customer_list: current customer_list_choice + audiences list
 *   - sub_niche: industry label + current sub_niche_choice
 *
 * Falls back gracefully when product_id resolves to nothing (LLM
 * hallucinated id, product deleted, etc.).
 */
export function enrichIntakeCardRequest(req, contextSnapshot, workingDraft) {
  if (!req) return null;
  const cs = contextSnapshot || {};
  const ui = workingDraft?.user_inputs || {};
  const decisions = workingDraft?.blot_decisions || {};
  const productId = req.product_id || ui.product_id_choice || null;
  const product = productId
    ? cs.business?.products?.find((p) => p.id === productId || p.shopify_product_id === productId) || null
    : null;

  const productPrefill = product ? {
    id: product.id,
    shopify_product_id: product.shopify_product_id,
    name: product.name,
    image_url: product.image_url || null,
    price_cents: product.price_cents ?? null,
    aov_cents: product.aov_cents ?? null,
    aov_source: product.aov_source ?? null,           // 'shopify_basket' | 'user_manual' | null
    aov_last_computed_at: product.aov_last_computed_at ?? null,
    margin_pct: product.margin_pct ?? null,
    product_type: product.product_type ?? null,
    // landing_page_url is loadProducts' field name for the products.product_url
    // column (renamed there to avoid confusion with the page_context.product_url).
    product_url: product.landing_page_url ?? null,
  } : null;

  // brandKit prefill is intentionally null for AOV/margin defaults — those
  // fields used to fall back to account-level business AOV/margin, which
  // produced misleading prefills when product economics differed from the
  // catalog average. Path C reads exclusively from the chosen product (or a
  // user override). Pricing card components no longer consume aov_cents_default
  // or margin_pct_default — leaving the prefill object null is the correct shape.
  const brandKitPrefill = null;

  // Card-type-specific extras
  let extras = {};
  if (req.card_type === "budget" || req.card_type === "schedule" || req.card_type === "budget_schedule") {
    // Single source of truth: blot_decisions.budget_recommendation +
    // budget_strategy, both computed deterministically every turn. Card +
    // LLM chat both read these so the math + words match.
    // `budget` and `schedule` are legacy aliases; ChatMessage routes them
    // all to StrategistBudgetScheduleCard.
    //
    // budget_extraction carries what the user stated IN-CHAT this turn
    // (daily, total, weekly/monthly rate, duration). The card uses it to
    // prefill the user's own number — never override what they said with
    // Blot's "recommended" floor. Without this, user says "$100/day" and
    // the card opens prefilled to the recommended $2,525 floor; that's
    // the bug we're fixing.
    extras = {
      objective: ui.objective_choice || "OUTCOME_SALES",
      industry: cs.business?.industry || null,
      recommendation: decisions.budget_recommendation || null,
      strategy: decisions.budget_strategy || null,
      budget_intent: ui.budget_intent || null,
      budget_extraction: ui.budget_extraction || null,
    };
  } else if (req.card_type === "geo") {
    extras = { geo: ui.geo_intent || null };
  } else if (req.card_type === "customer_list") {
    extras = {
      customer_list: ui.customer_list_choice ? { id: ui.customer_list_choice } : null,
      geo: ui.geo_intent || null,
      audiences: cs.meta?.audiences || [],
    };
  } else if (req.card_type === "meta_pixel") {
    extras = { pixel: ui.pixel_id_choice ? { id: ui.pixel_id_choice } : null };
  } else if (req.card_type === "sub_niche") {
    // Surface SAC restrictions on the card so the user sees what they're
    // agreeing to BEFORE picking. The base SAC (e.g. HOUSING for Real Estate)
    // applies regardless of sub_niche; the sub_niche refines which extra
    // categories layer on top (e.g. mortgage_financing adds CREDIT).
    const sacState = decisions.sac_state || null;
    extras = {
      industry_label: cs.business?.industry || null,
      sub_niche: ui.sub_niche_choice ? { id: ui.sub_niche_choice } : null,
      sac_state: sacState ? {
        regime: sacState.regime,
        categories: sacState.categories,
        restrictions: sacState.restrictions || [],
        openers: sacState.openers || [],
      } : null,
    };
  }

  return {
    ...req,
    product_id: product?.id || productId || null,
    prefill: { product: productPrefill, brand_kit: brandKitPrefill, ...extras },
  };
}


/**
 * Fused emit — write the plan row directly without routing through the LLM's
 * commit_propose → propose_plan_document hops. Used by all three "user just
 * cleared the last gate" paths (Proceed-to-plan click, post-card-submit, and
 * synthetic-trigger fast path) so the SAME turn that articulates the plan
 * also surfaces CampaignLinkCard.
 *
 * The strategist articulator already produced a v5-shaped proposed_plan in
 * workingDraft.blot_decisions, so we override prefilled.plan_version to "5.0"
 * (strategist plans are always v5). hypothesis_bet + restraint_reasons pass
 * through from the articulated plan; everything else is recomputed inside
 * proposePlanDocument from the deterministic builders.
 *
 * Returns { planDocument, error }. planDocument is non-null on success and
 * carries { plan_id, plan_data, campaign_entity_id, campaign_name } — the
 * exact shape the LLM tool-result branch in runStrategist produces, so
 * downstream metadata assembly is identical.
 */
export async function fusedEmitPlanDocument({
  supabase, userId, conversationId,
  brandKit, businessProfile,
  workingDraft, contextSnapshot,
}) {
  const proposedPlan = workingDraft?.blot_decisions?.proposed_plan || null;
  if (!proposedPlan) return { planDocument: null, error: "no_proposed_plan" };

  // composePrefilledFromWorkingDraft already stamps plan_version: "5.0" and
  // populates the v5 hypothesis + audience from the cascade.
  const prefilled = composePrefilledFromWorkingDraft({
    workingDraft, contextSnapshot, brandKit, businessProfile,
  });

  // The tool's defaults assume the bulk-intake `prefilled` shape (which
  // carries budget_cents, objective, schedule, etc.). The strategist's
  // composePrefilled doesn't populate those, so we build explicit args from
  // user_inputs + the chosen product. Without this, budget_cents defaults
  // to 0, budgetFeasibility rejects, and the tool returns an error.
  const ui = workingDraft.user_inputs || {};
  const budget = ui.budget_intent || {};
  const cs = contextSnapshot || {};
  const product = ui.product_id_choice
    ? (cs.business?.products || []).find(
        (p) => p.id === ui.product_id_choice || p.shopify_product_id === ui.product_id_choice,
      ) || null
    : null;

  // AOV cascade — match the strategist's per-product resolver (StrategistReviewCard
  // used the same logic before removal). Falls through user override → product
  // aov_cents → product price_cents.
  let aovCents = null;
  if (ui.aov_override_cents != null) aovCents = ui.aov_override_cents;
  else if (product?.aov_cents != null && product.aov_cents > 0) aovCents = product.aov_cents;
  else if (product?.price_cents != null && product.price_cents > 0) aovCents = product.price_cents;

  let marginPct = null;
  if (ui.margin_override_pct != null) marginPct = ui.margin_override_pct;
  else if (product?.margin_pct != null && product.margin_pct > 0) marginPct = product.margin_pct;

  const audienceType =
    !ui.customer_list_choice || ui.customer_list_choice === "cold_prospecting"
      ? "cold"
      : "warm";
  const audienceName =
    audienceType === "warm"
      ? cs.meta?.audiences?.find((a) => a.id === ui.customer_list_choice)?.name || null
      : null;
  const audienceDescription =
    audienceType === "cold"
      ? "Cold prospecting (Advantage+ Audience expansion)"
      : audienceName
        ? `Past buyers (${audienceName})`
        : "Past buyers";

  const productName = product?.name || ui.product_id_choice || "Campaign";
  const campaignName = productName === "Campaign" ? "Campaign" : `${productName} — Campaign`;

  const args = {
    hypothesis_bet: typeof proposedPlan.hypothesis_bet === "string" ? proposedPlan.hypothesis_bet : undefined,
    restraint_reasons: Array.isArray(proposedPlan.restraint_reasons) ? proposedPlan.restraint_reasons : undefined,
    campaign_name: campaignName,
    objective: "SALES",
    budget_cents: budget.amount_cents || 0,
    budget_period: budget.period || "daily",
    schedule: {
      ...(budget.start_date ? { start_date: budget.start_date } : {}),
      ...(budget.duration_days ? { duration_days: budget.duration_days } : {}),
    },
    audience_type: audienceType,
    audience_description: audienceDescription,
    product_focus: productName,
    aov_cents: aovCents,
    margin_percent: marginPct,
    image_urls: product?.image_url ? [product.image_url] : [],
  };

  const toolCtx = {
    supabase, userId, conversationId, brandKit, businessProfile,
    workingDraft, contextSnapshot,
    prefilled,
    // audienceConfig: minimal shape — the tool reads geo + excludeExistingCustomers
    // off it. Geo comes from user_inputs.geo_intent (set on the geo card submit).
    audienceConfig: {
      geo: ui.geo_intent || { country: "US", states: [] },
      excludeExistingCustomers: audienceType === "warm",
      customerListAudienceId: audienceType === "warm" ? ui.customer_list_choice : null,
      audiencePriorities: [],
    },
  };

  const tool = createProposePlanDocumentTool(toolCtx);
  try {
    const result = await tool.execute(args);
    const parsed = typeof result === "string" ? JSON.parse(result) : result;
    if (parsed?.error || !parsed?.plan_id) {
      return { planDocument: null, error: parsed?.error || "no_plan_id" };
    }
    return {
      planDocument: {
        plan_id: parsed.plan_id,
        plan_data: parsed.plan_data,
        campaign_entity_id: parsed.campaign_entity_id,
        campaign_name: parsed.campaign_name,
      },
      error: null,
    };
  } catch (err) {
    return { planDocument: null, error: err?.message || "fused_emit_threw" };
  }
}
