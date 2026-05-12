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

import { computeAttention } from "./computeAttention";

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
  lines.push(`**Heads up before we size this** — projected **${$(projected)} per customer** vs your **${$(breakEven)} break-even**, so we'd lose roughly **${$(lossCents)} per sale** at these rates (${$(aov)} average order at ${margin}% margin).`);
  lines.push("");
  lines.push("Three things worth knowing before you commit:");
  lines.push("");
  lines.push(`- **Raise the average order to ${targetAovCents ? $(targetAovCents) + "+" : "close the gap"}** — ${bundleHint}; offer a checkout upsell; introduce a tune-up or service add-on.`);
  lines.push(`- **Raise the margin to ~${targetMarginPct ?? "?"}%** — renegotiate supplier costs; consider drop-shipping a higher-margin variant; check if there's a private-label option.`);
  lines.push(`- **Pick a different product** — your catalog has ${altNames}, which may pencil out better.`);
  lines.push("");
  lines.push("Want to push through and size the budget anyway, or fix one of these first?");

  return lines.join("\n");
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
    extras = {
      objective: ui.objective_choice || "OUTCOME_SALES",
      industry: cs.business?.industry || null,
      recommendation: decisions.budget_recommendation || null,
      strategy: decisions.budget_strategy || null,
      budget_intent: ui.budget_intent || null,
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
 * Slim review_card_data — embedded in assistant message metadata when phase
 * lands in plan_review so ChatMessage can render the review card without a
 * follow-up fetch. Keep payload tight: just the bits the card actually
 * displays (one product, brand_kit defaults, audience names, draft itself).
 */
export function buildReviewCardData(workingDraft, contextSnapshot) {
  if (!workingDraft) return null;
  const ui = workingDraft.user_inputs || {};
  const cs = contextSnapshot || {};
  const product = cs.business?.products?.find((p) => p.id === ui.product_id_choice);
  const attention = computeAttention({ workingDraft, contextSnapshot: cs });
  return {
    working_draft: workingDraft,
    context_snapshot: {
      business: cs.business ? {
        name: cs.business.name,
        industry: cs.business.industry,
        // aov_cents / margin_pct deliberately omitted — Path C uses
        // per-product economics (the product is included below). Surfacing
        // account-level numbers here led the review card to label AOV as
        // "from your business economics" when it should read from the
        // chosen product's price/aov.
        products: product ? [product] : [],
      } : null,
      meta: cs.meta ? {
        pixel_id: cs.meta.pixel_id ?? null,
        audiences: (cs.meta.audiences || []).slice(0, 5).map((a) => ({ id: a.id, name: a.name })),
      } : null,
    },
    attention,
  };
}
