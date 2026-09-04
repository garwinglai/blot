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

import { buildCampaignName } from "@/lib/ads/plan/naming";
import { composePrefilledFromWorkingDraft } from "./composePrefilled";
import { createProposePlanDocumentTool } from "./proposePlanDocument";
import { effectiveLeadValueCents } from "./campaignMode";
import { resolveRevenuePerOrder } from "@/lib/ads/business/resolveRevenuePerOrder";
import { META_TO_BLOT } from "@/lib/ads/business/objectiveMapping";
import { refreshProductBands } from "@/services/benchmarks/refreshProductBands";
import { fallbackGeo } from "@/lib/ads/business/marketProfile";
import {
  bold,
  compose,
  metricLead,
  nextStep,
  optionList,
} from "@/lib/ai/shared/voicePrimitives";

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
// Path C utility: age in days from an ISO timestamp; "fresh" returned when null/invalid.
function ageDaysFromIso(iso) {
  if (!iso) return "never";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "never";
  return Math.floor((Date.now() - t) / (1000 * 60 * 60 * 24));
}

// Campaign naming lives in the shared naming module (the SoT for campaign /
// ad set / ad names) so the convention can't drift across surfaces. Convention:
//   {Product} | {Objective} | {Funnel} | {YYYY-MM}
//   e.g. "Blue Widget | Sales | Prospecting | 2026-06"

/**
 * The plan's objective, in Blot short format ("SALES" | "LEADS" | "TRAFFIC" |
 * "AWARENESS" | "ENGAGEMENT") — resolved from the STRATEGIST'S ACTUAL CHOICE,
 * not re-derived from intake booleans.
 *
 * The adaptive strategist may legitimately choose a different objective than
 * the intake suggested (honor-but-advise, upper-funnel inference). Its choice
 * lands in proposed_plan_meta.choice.objective / proposed_plan.campaigns[0]
 * (OUTCOME_ format). Top-level plan_data.objective, the campaign name, and the
 * push translator all read from what THIS returns — deriving it from `leadGen`
 * alone (the old behavior) split the plan's brain: brief said Awareness, push
 * said Sales.
 */
export function resolvePlanObjective({ workingDraft, proposedPlan, leadGen }) {
  const chosen =
    workingDraft?.blot_decisions?.proposed_plan_meta?.choice?.objective ||
    proposedPlan?.campaigns?.[0]?.objective ||
    null;
  if (chosen && META_TO_BLOT[chosen]) return META_TO_BLOT[chosen];
  return leadGen ? "LEADS" : "SALES";
}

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
 *           raise margin / pick a different product), with concrete dollar
 *           targets computed from rec. The levers are generic — we no longer
 *           name specific alternative SKUs (the catalog isn't pre-loaded; if
 *           the user wants specific comparisons the LLM calls get_top_products).
 *   Para 3: soft return question — "push through or fix one of these first?"
 *
 * Pure function. No I/O, no LLM. Reads only `rec`.
 */
export function composeProfitabilityResponse({ rec }) {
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

  // Label every dollar figure with its kind: projected = cost to acquire,
  // break-even = max acquisition cost that keeps the unit profitable, loss =
  // how much margin gets eaten per sale. AOV is order-history basket total
  // (not per-unit price) — always render as "average order value", never
  // as "/unit" or "/<product>".
  const aovTargetLabel = targetAovCents ? `${$(targetAovCents)}+` : "close the gap";
  return compose([
    metricLead({
      primary: { label: "cost to acquire a customer", cents: projected },
      compare: { label: "break-even cost per customer", cents: breakEven },
      loss: { cents: lossCents, perUnit: "in margin per sale" },
      context: { aov_cents: aov, margin_pct: margin },
    }),
    optionList(
      [
        `${bold(`Raise the average order value to ${aovTargetLabel}`)} by bundling with a complementary accessory or 2-pack discount, offering a checkout upsell, or adding a tune-up or service add-on.`,
        `${bold(`Raise the product margin to about ${targetMarginPct ?? "?"}%`)} by renegotiating supplier costs, considering a higher-margin drop-shipped variant, or checking for a private-label option.`,
        `${bold("Pick a different product")} with stronger unit economics, like a higher margin or a larger average order value.`,
      ],
      { lead: "Three things worth knowing before you commit:" },
    ),
    nextStep("Want to push through anyway, or fix one of these first?"),
  ]);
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
 *
 * `hydratedProduct` (optional): a product row in the loadProducts shape
 * (id, shopify_product_id, name, image_url, price_cents, aov_cents,
 * aov_source, aov_last_computed_at, margin_pct, product_type,
 * landing_page_url). When productId is set but the snapshot misses
 * (cache miss, recent Shopify import, cohort filter, parallel
 * product-switch race), the caller pre-fetches the row from the DB and
 * passes it here. Keeps the helper synchronous so existing tests stay
 * sync.
 */
export function enrichIntakeCardRequest(req, contextSnapshot, workingDraft, hydratedProduct = null) {
  if (!req) return null;
  const cs = contextSnapshot || {};
  const ui = workingDraft?.user_inputs || {};
  const decisions = workingDraft?.blot_decisions || {};
  const productId = req.product_id || ui.product_id_choice || null;
  const snapshotProduct = productId
    ? cs.business?.products?.find((p) => p.id === productId || p.shopify_product_id === productId) || null
    : null;
  // DB fallback when the snapshot misses but the caller pre-fetched the
  // row. Match by id OR shopify_product_id so either resolver works.
  const fallbackProduct = (!snapshotProduct && productId && hydratedProduct &&
    (hydratedProduct.id === productId || hydratedProduct.shopify_product_id === productId))
    ? hydratedProduct
    : null;
  const product = snapshotProduct || fallbackProduct;

  const productPrefill = product ? {
    id: product.id,
    shopify_product_id: product.shopify_product_id,
    name: product.name,
    image_url: product.image_url || null,
    price_cents: product.price_cents ?? null,
    aov_cents: product.aov_cents ?? null,
    aov_source: product.aov_source ?? null,           // 'shopify_basket' | 'user_manual' | 'user_override' | null
    aov_last_computed_at: product.aov_last_computed_at ?? null,
    margin_pct: product.margin_pct ?? null,
    product_type: product.product_type ?? null,
    // landing_page_url is loadProducts' field name for the products.product_url
    // column (renamed there to avoid confusion with the page_context.product_url).
    product_url: product.landing_page_url ?? null,
  } : null;

  // Working-draft overrides take precedence in the prefill so the card opens
  // with whatever the user has already stated (via extract_product_pricing or
  // a prior card submit), not the stale products-row value. This matches the
  // resolver cascade — effectiveAov / effectiveMargin both read overrides
  // first — so the card reads the same "effective" value the strategist
  // uses downstream. aov_source flips to "user_override" so the card's
  // Shopify-basket helper text doesn't mislead.
  if (productPrefill) {
    const aovOverride = ui.aov_override_cents;
    if (Number.isFinite(aovOverride) && aovOverride > 0) {
      productPrefill.aov_cents = aovOverride;
      productPrefill.aov_source = "user_override";
    }
    const marginOverride = ui.margin_override_pct;
    if (Number.isFinite(marginOverride) && marginOverride > 0) {
      productPrefill.margin_pct = marginOverride;
    }
  }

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
 * (strategist plans are always v5). restraint_reasons pass through from the
 * articulated plan; everything else is recomputed inside proposePlanDocument
 * from the deterministic builders.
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
  // Progress hook for the chat plan build's checklist: fired when the pre-launch landing-page
  // check commits to a URL. Threaded rather than given a module-level emitter so this stays a
  // pure function of its arguments for the non-chat callers that have no stream to write to.
  onDestinationCheckStart,
}) {
  const proposedPlan = workingDraft?.blot_decisions?.proposed_plan || null;
  if (!proposedPlan) return { planDocument: null, error: "no_proposed_plan" };

  // ── Path C: lazy refresh ─────────────────────────────────────────────
  // Plan composition reads `product.expected_bands` synchronously. If the
  // chosen product has no cached bands (or stale), refresh them inline
  // BEFORE composePrefilled runs. refreshProductBands skips work internally
  // when fresh+dimensions-match (force=false), so this is cheap on hits.
  //
  // First plan for a product: ~10-30s (LLM call + web search).
  // Subsequent plans: a few ms (DB freshness check, no refresh).
  const chosenProductId = workingDraft?.user_inputs?.product_id_choice || null;
  if (chosenProductId && supabase) {
    const chosenProduct = (contextSnapshot?.business?.products || []).find(
      (p) => p.id === chosenProductId || p.shopify_product_id === chosenProductId,
    );
    if (chosenProduct) {
      const refreshResult = await refreshProductBands({
        supabase, productId: chosenProduct.id, force: false,
      });

      // Refetch bands from DB whenever the cache has them but the local
      // contextSnapshot copy doesn't. Happens when:
      //  - refresh ran in THIS turn (refreshed=true) → fetch new bands
      //  - refresh skipped because DB is already fresh (refreshed=false,
      //    reason="fresh") but the local snapshot was loaded BEFORE a prior
      //    plan turn populated the bands → fetch to sync local with DB
      // The local snapshot is read-only/cached upstream, so we mutate the
      // chosenProduct object directly — composePrefilled reads from this
      // same object reference.
      const localHasBands = Array.isArray(chosenProduct.expected_bands) && chosenProduct.expected_bands.length > 0;
      const dbHasBands = (refreshResult.bandsCount || 0) > 0;
      if (dbHasBands && !localHasBands) {
        const { data: fresh } = await supabase
          .from("products")
          .select("expected_bands, bands_computed_at, bands_dimensions")
          .eq("id", chosenProduct.id)
          .maybeSingle();
        if (fresh) {
          chosenProduct.expected_bands = fresh.expected_bands;
          chosenProduct.bands_computed_at = fresh.bands_computed_at;
          chosenProduct.bands_dimensions = fresh.bands_dimensions;
        }
      }
    }
  }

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

  // Per-order revenue for the VALUE side (break-even / target CPA / ROAS) —
  // resolved via the SAME cascade the rest of the economics uses
  // (resolveRevenuePerOrder / effectiveAov): explicit per-plan override →
  // advertised UNIT PRICE (the default) → product basket AOV only as a no-price
  // last resort. This is the honest `revenue_per_order_cents`, stored in its own
  // field. The product-level basket AOV (shopify_basket OR user_manual) is a
  // store average dominated by returning + multi-item buyers — kept separately
  // as `aov_cents` for DISPLAY, never the break-even base (that was the
  // "$88.11 vs $31.10" inflation).
  const revenue = resolveRevenuePerOrder({
    override:
      ui.aov_override_cents != null && ui.aov_override_cents > 0
        ? { cents: ui.aov_override_cents }
        : null,
    product,
    // Subscriptions only. Kept in lockstep with composePrefilled and
    // buildAdaptiveStrategistInput — three call sites, one cascade, or the
    // brief and the budget card disagree about break-even again.
    statedLtvCents: cs?.business?.economics?.ltv_cents ?? null,
  });
  let revenuePerOrderCents = revenue?.cents ?? null;
  const revenueSource = revenue?.source ?? null;
  // TRUE basket AOV — display/context only.
  const basketAovCents = product?.aov_cents != null && product.aov_cents > 0 ? product.aov_cents : null;

  let marginPct = null;
  if (ui.margin_override_pct != null) marginPct = ui.margin_override_pct;
  else if (product?.margin_pct != null && product.margin_pct > 0) marginPct = product.margin_pct;

  // Lead-gen campaigns value a conversion at the lead value (deal × close rate),
  // not a product's AOV, and run the LEADS objective. campaign_mode (inputs-only)
  // is the same signal the gap systems branch on. Margin already resolves from
  // ui.margin_override_pct above (no product row for a lead-gen business).
  const leadGen = ui.campaign_mode === "lead_gen";
  if (leadGen) {
    // A lead's value is deal value × close rate — the per-order revenue for a
    // lead-gen campaign. No product basket applies.
    revenuePerOrderCents = effectiveLeadValueCents({ user_inputs: ui });
  }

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

  // ⚠️ FALL BACK TO THE BUSINESS, NOT TO A PLACEHOLDER. A plan with no pinned
  // product used to name itself the literal string "Campaign", and that string is
  // persisted into plan_data — so it reached Meta as a campaign actually called
  // "Campaign" (observed 2026-08-17 on a live push, while a sibling plan built
  // minutes earlier from the same brief was correctly named "Blot | Leads |
  // Prospecting | 2026-08"). The advertiser's own name is always known and always
  // better than a placeholder; "Campaign" now means we truly have nothing.
  const productName =
    product?.name || ui.product_id_choice || businessProfile?.business_name || "Campaign";
  // The objective the STRATEGIST chose (falls back to the intake's leadGen
  // signal only when no articulated choice exists). Drives top-level
  // plan_data.objective — what push, the campaign name, and the v5 math read.
  const planObjective = resolvePlanObjective({ workingDraft, proposedPlan, leadGen });
  const campaignName = buildCampaignName({
    productName,
    objective: planObjective,
    audienceType,
    startDate: budget.start_date,
  });

  const args = {
    restraint_reasons: Array.isArray(proposedPlan.restraint_reasons) ? proposedPlan.restraint_reasons : undefined,
    campaign_name: campaignName,
    objective: planObjective,
    budget_cents: budget.amount_cents || 0,
    budget_period: budget.period || "daily",
    schedule: {
      ...(budget.start_date ? { start_date: budget.start_date } : {}),
      ...(budget.duration_days ? { duration_days: budget.duration_days } : {}),
    },
    audience_type: audienceType,
    audience_description: audienceDescription,
    // revenue_per_order_cents = break-even base (unit price by default).
    // aov_cents = TRUE basket AOV (display only). price_cents = unit price.
    revenue_per_order_cents: revenuePerOrderCents,
    revenue_source: revenueSource,
    aov_cents: basketAovCents,
    margin_percent: marginPct,
    price_cents: product?.price_cents ?? null,
    image_urls: product?.image_url ? [product.image_url] : [],
    // Asset references captured from #-mentions during the plan chat — flows
    // through to plan_data.asset_ids so the creative phase knows which images
    // the user shared during planning. Always passes the array (possibly
    // empty) so the downstream merge with prefilled.asset_ids stays clean.
    asset_ids: Array.isArray(ui.asset_ids) ? ui.asset_ids : [],
  };

  const toolCtx = {
    supabase, userId, conversationId, brandKit, businessProfile,
    workingDraft, contextSnapshot,
    prefilled,
    onDestinationCheckStart,
    // audienceConfig: minimal shape — the tool reads geo + excludeExistingCustomers
    // off it. Geo comes from user_inputs.geo_intent (set on the geo card submit).
    audienceConfig: {
      // ⚠️ NOT "US". An unset geo used to hand the strategist a fabricated
      // American market, so its whole reasoning chain — competitors, CPM
      // expectations, seasonality — ran against a country nobody had chosen.
      // Fall back to what the business actually told us (its saved market, then
      // its address), and to NOTHING when we genuinely do not know. The
      // deterministic geo pass-through still decides what gets bought; this only
      // governs what the model is told.
      geo: ui.geo_intent || fallbackGeo(contextSnapshot),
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
        // Carry the recovery flag so the caller (build_campaign) knows this was
        // an already-existing plan surfaced unchanged — it must NOT re-build.
        ...(parsed.already_existed && { already_existed: true }),
      },
      error: null,
    };
  } catch (err) {
    return { planDocument: null, error: err?.message || "fused_emit_threw" };
  }
}
