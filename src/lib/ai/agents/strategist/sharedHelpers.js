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
