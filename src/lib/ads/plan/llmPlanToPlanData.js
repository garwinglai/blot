/**
 * Translate LLM-articulated plan output into the plan_data JSONB shape
 * consumed by getCampaignsFromPlan + push.js.
 *
 * Why a translator: the LLM output schema is opinionated about explicit field
 * names (delivery_type, advantage_audience, etc.). The plan_data shape is the
 * legacy contract push.js reads from. This module keeps them decoupled — the
 * LLM schema can evolve without breaking push.js, and vice versa.
 *
 * The translation is mostly a 1:1 field map with two enrichments:
 *   1. Derive `structure_type` from `delivery_type` for legacy consumers
 *   2. Name every ad set from its finished targeting, never from the model
 */

import { classifyAudienceStateLoose } from "@/lib/audiences/state";
import { normalizeGeo } from "./helpers/buildTargeting";
import { isUpperFunnelObjective } from "@/lib/ads/business/objectiveMapping";
import { buildAdSetName } from "./naming";

/**
 * @param {Object} llmPlan - PlanOutputSchema-conforming output from llmPlanGenerator
 * @param {Object} ctx - { workingDraft, contextSnapshot, decisionContext, computeBudgetRec }
 * @returns {Object} plan_data JSONB
 */
export function llmPlanToPlanData(llmPlan, ctx = {}) {
  if (!llmPlan || !Array.isArray(llmPlan.campaigns)) {
    return null;
  }

  const { workingDraft, contextSnapshot, decisionContext, computeBudgetRec } = ctx;
  const product = chosenProductFromContext(workingDraft, contextSnapshot);

  // Geo is a DETERMINISTIC pass-through of the user's saved region default (Brand
  // Kit → Business), NOT an LLM decision. The LLM articulator/adaptive strategist's
  // targeting schema only carries { countries, regions } and silently drops the
  // local-radius (custom_locations) shape — so a salon's "within 10 mi of Austin"
  // would become nationwide US. We normalize the saved geo_intent once here and
  // stamp it onto every ad set below, overriding whatever geo the LLM produced.
  // Unset → normalizeGeo(null) → { countries: ["US"] }, matching the prior default.
  //
  // ⚠️ EXCEPT WHEN IT IS UNRESOLVED, which is a different thing from unset. A
  // local business whose location Blot could not work out carries type
  // "unresolved" and normalizes to null. The plan still assembles — the draft and
  // the creative are not blocked, per the owner's call — but nothing downstream is
  // allowed to read that as "nationwide". The launch is blocked instead, at the
  // review checkpoint, where it can be fixed with an address or a city.
  const geoIntent = workingDraft?.user_inputs?.geo_intent || null;
  const geoUnresolved = geoIntent?.type === "unresolved";
  const savedGeo = normalizeGeo(geoIntent);
  // normalizeGeo keeps only the Meta shape (countries/regions/custom_locations).
  // Re-attach the local radius's structured street address so translateAdSet can
  // stamp it onto each ad set for the Region editor to read back — display-only,
  // never sent to Meta.
  const rawLocalAddress = geoIntent?.local_address || null;
  if (rawLocalAddress && savedGeo?.custom_locations?.length) savedGeo.local_address = rawLocalAddress;

  // Expected cost per result the user SEES. Funnel/benchmark projections anchor
  // projected_cpa_cents to the conservative HIGH end of the range for budget
  // sizing — but quoting that as the "expected" CPA reads as "the middle is the
  // top of the range." When the chosen value sits exactly at range.high (the
  // high-anchor signature), surface the honest midpoint instead. Point-estimate
  // sources (past campaigns, product learnings) report a real central CPA and
  // pass through unchanged. Budget sizing (recommended_daily) still uses the high.
  const expectedCpaRaw = decisionContext?.recommendation?.primary_path?.expected_outcome?.projected_cpa_cents
    ?? computeBudgetRec?.projected_cpa_cents
    ?? null;
  const expectedCpaForDisplay = midpointIfHighAnchored(
    expectedCpaRaw,
    computeBudgetRec?.projected_cpa_range_cents,
  );

  // Upper-funnel objectives have no sale, so the CPA trio must be null — even
  // when a budget_recommendation with sale numbers exists (it can, if the
  // product carries economics). This is the CHOKEPOINT: every plan_data flows
  // through here, and the `?? computeBudgetRec` fallbacks below would otherwise
  // pull those sale CPAs back in and defeat the decision-context null.
  const upperFunnel = isUpperFunnelObjective(llmPlan.campaigns[0]?.objective);

  // Derive plan-level totals from sum of campaign budgets
  const totalDailyCents = llmPlan.campaigns.reduce((acc, c) => {
    return c.budget_period === "daily" ? acc + (c.budget_cents || 0) : acc;
  }, 0);

  const planData = {
    plan_version: "5.0",
    built_at: new Date().toISOString(),

    objective: llmPlan.campaigns[0]?.objective || "OUTCOME_SALES",
    constraint_regime: workingDraft?.blot_decisions?.sac_state?.regime || "standard",
    special_ad_categories: llmPlan.campaigns[0]?.special_ad_categories || [],

    // Pinned pixel — the plan is the contract for WHICH pixel the campaign
    // launches on (push verifies it, never re-picks). Deterministic stitch
    // from the user's choice or the resolved account pixel, never LLM-written.
    pixel_id: workingDraft?.user_inputs?.pixel_id_choice
      || contextSnapshot?.meta?.pixel_id
      || null,

    // Multi-campaign normalized — getCampaignsFromPlan reads this directly
    campaigns: llmPlan.campaigns.map((c) => translateCampaign(c, savedGeo, geoUnresolved)),

    // No geo label stored — the brief's Region row derives it from the targeting
    // at read time (formatGeoSummary), so it can't drift or drop on persist.

    // Plan-level economics + thresholds (filled from decision_context, NOT LLM).
    // Forced null for upper-funnel — no sale, no CPA bar (see `upperFunnel` above).
    target_cpa_cents: upperFunnel ? null : (decisionContext?.recommendation?.primary_path?.target_cpa_cents
      ?? computeBudgetRec?.target_cpa_cents
      ?? null),
    break_even_cpa_cents: upperFunnel ? null : (decisionContext?.recommendation?.primary_path?.break_even_cpa_cents
      ?? computeBudgetRec?.break_even_cpa_cents
      ?? null),
    expected_cpa_cents: upperFunnel ? null : expectedCpaForDisplay,
    expected_cpa_confidence: upperFunnel ? null : (decisionContext?.recommendation?.primary_path?.expected_outcome?.confidence
      ?? computeBudgetRec?.projected_confidence
      ?? null),
    expected_cpa_source: upperFunnel ? null : (decisionContext?.recommendation?.primary_path?.expected_outcome?.source
      ?? computeBudgetRec?.projected_source
      ?? null),

    // Upper-funnel bar — the cost-per-result equivalent of expected_cpa (null
    // for conversion objectives). Carried top-level from decision_context so
    // the plan brief and the analysis ledger read one place, same as the CPAs
    // above. buildUpperFunnelPlan's economics is dropped by structureToProposedPlan
    // (which keeps only campaigns[]), so this channel is the ONLY path the bar
    // travels to plan_data on the adaptive route.
    expected_cost_per_result_cents: decisionContext?.recommendation?.primary_path?.expected_cost_per_result_cents ?? null,
    expected_cost_per_result_confidence: decisionContext?.recommendation?.primary_path?.expected_cost_per_result_confidence ?? null,
    expected_cost_per_result_source: decisionContext?.recommendation?.primary_path?.expected_cost_per_result_source ?? null,
    projected_weekly_results: decisionContext?.recommendation?.primary_path?.projected_weekly_results ?? null,

    // Daily total (legacy consumers)
    daily_budget_cents: totalDailyCents > 0 ? totalDailyCents : (workingDraft?.user_inputs?.budget_intent?.amount_cents ?? null),
    budget_cents: totalDailyCents > 0 ? totalDailyCents : (workingDraft?.user_inputs?.budget_intent?.amount_cents ?? null),
    budget_period: workingDraft?.user_inputs?.budget_intent?.period || "daily",

    // Optional HARD spend cap (cents) — only set when the user consented to a
    // total ceiling during gathering (proposeCampaignPlan gates it). Push sends
    // it to Meta as the campaign spend_cap; the brief exposes it as an editable
    // row. Null = no cap, the default (budget x duration governs spend).
    spend_cap_cents: workingDraft?.user_inputs?.spend_cap_cents ?? null,

    // Meta's "Optimize text per person", as Blot ruled it for THIS campaign
    // (proposeCampaignPlan gates it; absent = no ruling, and the copy's own
    // shape decides per ad at launch). The brief exposes it as an editable row
    // where the owner's choice overrides Blot's. See lib/ads/creative/textPlacement.js.
    creative_settings: {
      text_placement: workingDraft?.user_inputs?.text_placement ?? null,
    },

    // Schedule (legacy field name)
    schedule: workingDraft?.user_inputs?.budget_intent?.start_date || workingDraft?.user_inputs?.budget_intent?.duration_days
      ? {
          start_date: workingDraft.user_inputs.budget_intent.start_date || null,
          duration_days: workingDraft.user_inputs.budget_intent.duration_days || null,
        }
      : null,

    // Lead destination (LEADS only) — WEBSITE or INSTANT_FORM. The one truth the
    // brief, getPlanLeadDestination, and push read; null for non-leads plans.
    ...(llmPlan.lead_conversion_location ? { lead_conversion_location: llmPlan.lead_conversion_location } : {}),

    // Cosmetic v5 fields
    restraint_reasons: llmPlan.restraint_reasons || [],
    ad_set_decision: llmPlan.ad_set_decision || null,

    // Canonical product object (planAccessors) — single home for identity +
    // the ad landing URL. Field names match composePrefilled's product_focus.
    product_focus: product
      ? {
          product_id: product.id || null,
          name: product.name || product.title || null,
          price_cents: product.price_cents ?? product.aov_cents ?? null,
          margin_percent: product.margin_percent ?? product.margin_pct ?? null,
          image_url: product.image_url || null,
          landing_url: product.landing_page_url || product.product_url || null,
        }
      : null,

    // Sub-niche (SAC industries)
    sub_niche: workingDraft?.user_inputs?.sub_niche_choice || null,

    // Strategist's heads-up notes — surfaced on CampaignLinkCard so the
    // founder sees the same trade-offs Blot reasoned about, not just the
    // happy-path number. Computed deterministically from decision_context +
    // budget_recommendation + context_snapshot. Never LLM-written.
    decision_notes: buildDecisionNotes({ decisionContext, computeBudgetRec, contextSnapshot, workingDraft }),

    audit: {
      created_at: new Date().toISOString(),
      generated_by: "llm_plan_articulator",
    },
  };

  // Blot's audience call, decided during gathering. Interests only reach here when
  // Blot chose to bind delivery to them (already resolved to real Meta {id,name} in
  // proposeCampaignPlan), so they arrive with Advantage+ expansion switched off on
  // that ad set; targeting_reason renders the reasoning on the ad set so the brief
  // shows a deliberate call, not a blank. Applied AFTER the translate so it overrides
  // the LLM's empty targeting. No-op when Blot left the audience to Meta.
  applyTargetingDecision(planData, workingDraft);

  // Named last, from the finished ad sets, so the name reads the audience call above.
  for (const campaign of planData.campaigns) {
    for (const adSet of campaign.ad_sets) adSet.name = buildAdSetName(adSet, { planData });
  }

  // === PLAN_DATA (PERSISTED) SCHEMA ===
  // Final translated plan_data JSONB — this is what gets saved to
  // campaign_plans.plan_data and read by getCampaignsFromPlan + push.js.
  // Differs from the raw LLM output by: legacy structure_type derivation,
  // targeting reshape, and the stitched-in computed block (target_cpa,
  // break_even_cpa, expected_cpa) sourced from decision_context, not LLM.
  console.log("[plan:plan_data:PERSISTED_SCHEMA]");
  console.dir(planData, { depth: null, colors: true, maxArrayLength: null });

  return planData;
}

/**
 * Apply Blot's gathering-phase audience call to the PROSPECTING ad set (always
 * the first ad set — buildSalesPlan/buildLeadsPlan push it first, retention
 * second). Interests narrow only the cold audience; retention keeps its
 * past-customer targeting. targeting_rationale lives on the ad-set root (not
 * inside `targeting`), so push ignores it — it's display only. Mutates in place;
 * no-op when there's neither a seed nor a reason.
 */
function applyTargetingDecision(planData, workingDraft) {
  const ui = workingDraft?.user_inputs || {};
  const seed = Array.isArray(ui.seed_interests)
    ? ui.seed_interests.filter((i) => i?.id && i?.name).map((i) => ({ id: String(i.id), name: i.name }))
    : [];
  const reason = typeof ui.targeting_reason === "string" ? ui.targeting_reason.trim() : "";
  if (!seed.length && !reason) return;
  const prospecting = planData?.campaigns?.[0]?.ad_sets?.[0];
  if (!prospecting) return;
  if (reason) prospecting.targeting_rationale = reason;
  // Advantage+ delivers past named interests, so a bound audience needs it off: with it
  // on, the interests neither hold delivery nor read as a test of those interests.
  if (seed.length) prospecting.targeting = { ...(prospecting.targeting || {}), interests: seed, advantage_audience: false };
}

/**
 * Translate one LLM campaign → plan_data campaign entry.
 * Maps delivery_type to legacy structure_type for getCampaignsFromPlan.
 */
// When a CPA sits exactly at the high end of its projected range, the cascade
// anchored it there for conservative budget sizing — return the range midpoint
// as the honest "expected" value. Otherwise (point estimate, no range) pass through.
function midpointIfHighAnchored(cpaCents, range) {
  if (cpaCents == null || !range) return cpaCents ?? null;
  if (typeof range.high === "number" && cpaCents === range.high) {
    if (typeof range.mid === "number") return range.mid;
    if (typeof range.low === "number") return Math.round((range.low + range.high) / 2);
  }
  return cpaCents;
}

function translateCampaign(campaign, savedGeo, geoUnresolved = false) {
  const isAsc = campaign.delivery_type === "ADVANTAGE_PLUS_SHOPPING";
  return {
    purpose: campaign.purpose,
    campaign_role: campaign.campaign_role,
    structure_type: isAsc ? "ADVANTAGE_PLUS" : "MANUAL",
    delivery_type: campaign.delivery_type,
    catalog_id: campaign.catalog_id || null,
    objective: campaign.objective,
    budget_pct: campaign.budget_pct_of_plan,
    budget_cents: campaign.budget_cents,
    budget_period: campaign.budget_period,
    budget_level: campaign.budget_level,
    ...(campaign.bid_strategy ? { bid_strategy: campaign.bid_strategy, bid_amount_cents: campaign.bid_amount_cents ?? null } : {}),
    special_ad_categories: campaign.special_ad_categories || [],
    ad_sets: (campaign.ad_sets || []).map((as, i) => translateAdSet(as, i, savedGeo, geoUnresolved)),
  };
}

/**
 * Translate one LLM ad set → plan_data ad_set entry.
 * Most fields are 1:1; targeting object is reshaped to the structure
 * push.js expects (advantage_audience boolean, excluded_custom_audiences array).
 */
function translateAdSet(adset, idx, savedGeo, geoUnresolved = false) {
  // Geo comes from the deterministic saved-region pass-through (savedGeo),
  // never the LLM's targeting.geo — so countries, states (regions), and local
  // radius (custom_locations) all survive to push.js. Falls back to the LLM's
  // countries only if savedGeo is somehow absent (older callers without ctx).
  //
  // ⚠️ AN UNRESOLVED LOCATION TAKES NO FALLBACK. Without this branch the null
  // savedGeo would fall through to normalizeGeo(null) and come back as
  // countries: ["US"] — reintroducing the exact silent nationwide default this
  // change exists to remove, one line below the comment saying we removed it.
  const geo = geoUnresolved ? null : (savedGeo || normalizeGeo(adset.targeting?.geo || null));
  const targeting = {
    countries: geo?.countries || [],
    regions: geo?.regions || [],
    cities: geo?.cities || [],
    custom_locations: geo?.custom_locations || [],
    // Carried so the review checkpoint and the brief can tell "no location yet"
    // apart from "targeting nowhere", which look identical in the arrays above.
    ...(geoUnresolved ? { geo_unresolved: true } : {}),
    // Display-only structured address for a local radius (see llmPlanToPlanData
    // header) — lets the Region editor repopulate the address; not sent to Meta.
    ...(geo?.custom_locations?.length && geo.local_address ? { local_address: geo.local_address } : {}),
    age_min: adset.targeting?.age?.min ?? 18,
    age_max: adset.targeting?.age?.max ?? 65,
    advantage_audience: adset.targeting?.advantage_audience === true,
    custom_audiences: (adset.targeting?.custom_audiences || []).map((a) => ({ id: a.audience_id })),
    excluded_custom_audiences: (adset.targeting?.excluded_custom_audiences || []).map((a) => ({
      id: a.audience_id,
    })),
    interests: adset.targeting?.interests || [],
  };

  return {
    // No name here. The model's name is never used: it could contradict the
    // targeting beside it, and the name is what the owner reads in Ads Manager.
    // llmPlanToPlanData names every ad set once the plan is assembled.
    role: adset.audience_role || "cold",
    audience_type: adset.audience_role || "cold",
    ad_set_id_local: `local_${adset.audience_role || "cold"}_${idx}`,
    targeting,
    optimization_event: adset.optimization_event,
    // Resolved lead-path fields (LEADS only) — carried so getPlanLeadDestination
    // can infer the destination from the ad set even if the top-level field is
    // absent, and so the analyzer reads the true optimization goal.
    ...(adset.optimization_goal ? { optimization_goal: adset.optimization_goal } : {}),
    ...(adset.promoted_object ? { promoted_object: adset.promoted_object } : {}),
    billing_event: adset.billing_event || "IMPRESSIONS",
    bid_strategy: adset.bid_strategy || "LOWEST_COST_WITHOUT_CAP",
    bid_amount_cents: adset.bid_amount_cents || null,
    budget_split_pct: adset.budget_split_pct,
    budget_cents: adset.budget_cents,
    start_time: adset.start_time || null,
    end_time: adset.end_time || null,
    creative_brief: adset.creative_brief || null,
    kill_rules: adset.kill_rules || null,
    refresh_cadence_days: adset.refresh_cadence_days || null,
    // Legacy field name expected by push.js
    exclude_existing_customers: (adset.targeting?.excluded_custom_audiences || []).length > 0,
  };
}

function chosenProductFromContext(workingDraft, contextSnapshot) {
  const productId = workingDraft?.user_inputs?.product_id_choice;
  if (!productId) return null;
  return (contextSnapshot?.business?.products || []).find((p) => p.id === productId) || null;
}

/**
 * Build the strategist's heads-up notes — deterministic call-outs about the
 * trade-offs Blot weighed when articulating this plan.
 *
 * Each note has:
 *   { key, severity: 'critical' | 'warn' | 'info', title, detail }
 *
 * Two consumers:
 *   1. plan_data.decision_notes — persisted with the plan for the plan-detail
 *      view + future audit / performance-review surfaces.
 *   2. FUSED EMIT system prompt — injected into the strategist LLM's context
 *      with an instruction to articulate them in chat voice (folded into the
 *      response, not bullet-listed). This is the user-facing surface today.
 *
 * Severity drives ordering when rendered as a list. `critical` is for things
 * the founder should genuinely weigh (e.g. plan loses money per sale at
 * projected rates). `warn` is for trade-offs they should know about
 * (optimization-event substitution, no Meta connection). `info` is for
 * context worth knowing (no catalog, seasonality, list usage).
 */
export function buildDecisionNotes({ decisionContext, computeBudgetRec, contextSnapshot, workingDraft }) {
  const notes = [];
  const primary = decisionContext?.recommendation?.primary_path;
  if (!primary) return notes;

  const expected = primary.expected_outcome?.projected_cpa_cents;
  const breakEven = primary.break_even_cpa_cents;
  const dollars = (cents) => `$${Math.round(cents / 100).toLocaleString()}`;

  // 0. User-stated CPA — the projection came from a number the user reported
  // from their own campaigns, not from Blot's data. Honor it, but ask them to
  // verify: a single self-reported figure can be stale or measured differently
  // (7-day vs 1-day attribution, blended vs cold). Non-blocking, err cautious.
  if (computeBudgetRec?.projected_source === "user_stated") {
    const statedCpa = computeBudgetRec?.projected_cpa_cents;
    notes.push({
      key: "projection_user_stated",
      severity: "info",
      title: statedCpa != null
        ? `This plan uses the ${dollars(statedCpa)} cost per sale you shared`
        : "This plan uses the cost per sale you shared",
      detail: "We're projecting from your own number instead of category estimates, which is the right call when it's real. Two things to keep it honest: connect the Meta account or campaign it came from so we can verify it against live delivery, and tell us how recent it is. If it's a few months old or measured differently than this campaign will be, treat the projection as a starting point we'll tighten once real data lands.",
    });
  }

  // 1. Profitability gap — projected CPA exceeds break-even.
  // 20% buffer before we flag "critical"; below that, the gap is within
  // normal first-week learning-phase noise and not worth shouting about.
  if (expected != null && breakEven != null && expected > breakEven * 1.05) {
    const lossPerSale = expected - breakEven;
    const overagePct = Math.round(((expected - breakEven) / breakEven) * 100);
    const severity = expected > breakEven * 1.20 ? "critical" : "warn";
    notes.push({
      key: "profitability_gap",
      severity,
      title: `Projected cost to acquire a customer is ${overagePct}% above your break-even per customer`,
      detail: `At projected rates, each sale costs ${dollars(expected)} to acquire but your break-even cost per customer is ${dollars(breakEven)} — about ${dollars(lossPerSale)} in lost margin per sale. The plan still runs, but you should weigh: (1) lift average order value (AOV) via bundles or upsells, (2) accept the early spend as the cost of learning the channel, or (3) wait for off-season tailwind if there's seasonality at play.`,
    });
  }

  // 1b. Objective advisory — the user explicitly asked for an objective the
  // strategist honored but would not have chosen on its own. Honor-but-advise:
  // info-level, never a block (the plan is built for what they asked).
  if (primary.objective_advisory) {
    notes.push({
      key: "objective_advisory",
      severity: "info",
      title: "Heads up on the objective you picked",
      detail: primary.objective_advisory,
    });
  }

  // Pixel signal, computed up front because the optimization-event note below
  // needs to know WHY the event was substituted. No pixel → buildSalesPlan
  // clamps the event to LINK_CLICK for VALIDITY (Meta can't optimize on a
  // conversion event with no pixel) — a different cause than the learning-floor
  // cascade (which downgrades PURCHASE → ATC/VIEW_CONTENT when the budget can't
  // clear ~50 events/week WITH a pixel present).
  const setupState = contextSnapshot?.setup_state || {};
  const purchaseVolume = contextSnapshot?.meta?.pixel_event_volumes_28d?.PURCHASE ?? null;
  const accountPixels = contextSnapshot?.meta?.pixels || [];
  const userPickedPixel = workingDraft?.user_inputs?.pixel_id_choice != null;
  const isSalesObjective = primary.objective === "OUTCOME_SALES" || primary.objective === undefined;
  // The pixel is missing for a sales objective → the LINK_CLICK substitution is
  // caused by the pixel gap, and pixel_required_missing (critical) owns that
  // explanation. Used to suppress the misleading learning-floor note below.
  const pixelMissingForSales = isSalesObjective && !userPickedPixel && accountPixels.length === 0;

  // 2. Optimization event substitution — chosen event != PURCHASE on a Sales plan.
  // Skip when the event is LINK_CLICK BECAUSE there's no pixel: that's a validity
  // clamp, not a learning-floor tradeoff, and the critical pixel note already
  // explains "Meta can only optimize for link clicks." Firing the learning-floor
  // note here would misattribute the cause and read as redundant.
  const substitutedByPixelGap = primary.optimization_event === "LINK_CLICK" && pixelMissingForSales;
  if (
    isSalesObjective &&
    primary.optimization_event &&
    primary.optimization_event !== "PURCHASE" &&
    !substitutedByPixelGap
  ) {
    const label = {
      INITIATE_CHECKOUT: "checkouts started",
      ADD_TO_CART: "add-to-carts",
      VIEW_CONTENT: "product page views",
    }[primary.optimization_event] || primary.optimization_event.toLowerCase().replace(/_/g, " ");
    notes.push({
      key: "optimization_event_substituted",
      severity: "warn",
      title: `Optimizing for ${label}, not purchases`,
      detail: `Meta needs ~50 of the optimization event per ad set every 7 days to reliably learn. At your budget, optimizing directly on purchases stays below that learning floor — so we're optimizing on ${label}, the nearest upstream signal that's sustainable. Your early reports will show ${label} as the primary number, not sales. As volume grows we can upgrade the optimization event.`,
    });
  }

  // 3. Pixel signal — no Meta connection at all is the bigger flag.
  if (setupState.has_meta === false) {
    // Bumped to critical: blocks launch end-to-end (no ad account to push to).
    notes.push({
      key: "no_meta_connection",
      severity: "critical",
      title: "Meta isn't connected — campaign can't launch yet",
      detail: "Your Meta ad account isn't connected, so the campaign has nowhere to launch to. Cost projections in this plan come from industry benchmarks for your category, not your actual account data, so real CPAs after launch can diverge meaningfully. Connect Meta before pushing so first-week numbers have somewhere to learn from.",
    });
  }
  // Pixel is independently required for sales objectives. Fires even when Meta
  // isn't connected — the founder needs to know both gaps up front, not learn
  // about the pixel only after they've connected Meta.
  if (pixelMissingForSales) {
    notes.push({
      key: "pixel_required_missing",
      severity: "critical",
      title: "Pixel needed before launch",
      detail: "A pixel — the tracking snippet on your site that tells Meta when someone buys, adds to cart, or views a product — is required to optimize this campaign for sales. Without one, Meta can only optimize for link clicks, so you'd pay for traffic to the landing page, not purchases. Wire up a pixel before pushing so Meta can learn on real sales signal.",
    });
  } else if (purchaseVolume != null && purchaseVolume < 10) {
    notes.push({
      key: "pixel_low_signal",
      severity: "warn",
      title: "Pixel has thin purchase history",
      detail: `Your pixel has ${purchaseVolume} purchase events in the last 28 days. Meta typically needs at least 10 to optimize reliably on purchases — below that, the algorithm learns slowly and CPAs are unstable in the first week. Adding Conversions API (CAPI) roughly doubles event capture vs. the browser pixel alone.`,
    });
  }

  // 4. Audience role — list used for exclusion, not targeting.
  const audChoice = workingDraft?.user_inputs?.customer_list_choice;
  const audienceRow = audChoice && audChoice !== "cold_prospecting"
    ? (contextSnapshot?.meta?.audiences || []).find((a) => a.id === audChoice)
    : null;
  const retentionViable = decisionContext?.feasibility?.retention_ad_set_viable;
  // Pre-compute audience state once — both 4 and 4b read it.
  const audienceState = audienceRow
    ? classifyAudienceStateLoose({
        status: audienceRow.status,
        matchCount: audienceRow.meta_match_count,
        deliveryStatus: audienceRow.meta_delivery_status,
        operationStatus: audienceRow.meta_operation_status,
        isFloor: audienceRow.meta_match_count_is_floor,
      })
    : null;
  // 4a. Customer list still processing — Meta hasn't finished matching yet.
  // Surface BEFORE the cold_only check so the user understands the list is
  // pending, not just "too small". Once matching completes the next plan run
  // will swap this for cold_only_audience or unlock retention.
  if (audienceRow && (audienceState === "matching" || audienceState === "tos_pending")) {
    notes.push({
      key: "audience_still_matching",
      severity: "info",
      title: "Your customer list is still being processed",
      detail: "Meta is still matching your uploaded list against its user base. This typically takes 24 to 48 hours. The plan can still be reviewed now, and the list will kick in for exclusion and targeting as soon as Meta finishes processing.",
    });
  } else if (audienceRow && !retentionViable) {
    notes.push({
      key: "cold_only_audience",
      severity: "info",
      title: "Your customer list is being used for exclusion, not targeting",
      detail: `Your uploaded list is under Meta's 1,000-matched-user privacy floor (or hasn't finished matching), so we can't commit a dedicated retention ad set to it. The list IS being excluded from cold prospecting so you don't pay to re-target past buyers. Grow the matched list above 1,000 and we can unlock a separate retention ad set with cheaper CPAs.`,
    });
  }

  // 4b. Cold prospecting with no past-buyer list on the account → ads may
  // reach existing customers. Only fires when the user explicitly picked
  // cold_prospecting AND no usable customer list exists for exclusion. If a
  // list IS on the account but not picked, that's a different (intentional)
  // choice we don't second-guess here.
  const accountAudiences = contextSnapshot?.meta?.audiences || [];
  const hasUsableList = accountAudiences.some((a) => {
    const state = classifyAudienceStateLoose({
      status: a.status,
      matchCount: a.meta_match_count,
      deliveryStatus: a.meta_delivery_status,
      operationStatus: a.meta_operation_status,
      isFloor: a.meta_match_count_is_floor,
    });
    return state === "ready";
  });
  if (audChoice === "cold_prospecting" && !hasUsableList) {
    notes.push({
      key: "no_past_buyer_exclusion",
      severity: "info",
      title: "Past buyers aren't being excluded",
      detail: "No customer list is set, so ads may reach people who've already bought from you. If you upload your past customers, we'll exclude them automatically so the budget goes to new buyers only.",
    });
  }

  // 5. Seasonality — surface the off-season caveat if the funnel estimator
  //    flagged one. The full caveat text is too long; lift the headline.
  //    Strip the ALL-CAPS "OFF-SEASON TIMING:" / "PIXEL MATURITY UNKNOWN:" style
  //    prefix the funnel estimator likes to prepend — the LLM reads cleaner
  //    source text without sysadmin-style labels.
  const caveats = computeBudgetRec?.funnel_estimate?.caveats || [];
  const seasonalityCaveat = caveats.find((c) => /off.?season|seasonal/i.test(c));
  if (seasonalityCaveat) {
    const cleaned = seasonalityCaveat.replace(/^[A-Z][A-Z\s]{2,}:\s*/, "");
    notes.push({
      key: "seasonality",
      severity: "info",
      title: "Seasonality matters for this product",
      detail: cleaned.length > 320 ? `${cleaned.slice(0, 317)}...` : cleaned,
    });
  }

  // 6. No catalog → no ASC. Gated on product_count >= 5 because ASC + DCO are
  //    built for portfolio campaigns. For single-product or near-single-product
  //    brands, manual campaigns are equivalent — per current Meta guidance, ASC
  //    delivers its 15-30% CPA edge over manual when the catalog has enough
  //    SKUs for Meta to dynamically select which one to show each viewer.
  //    Flagging this for sub-5-product brands is noise.
  const ascAvailable = decisionContext?.feasibility?.asc_available;
  const productCount = contextSnapshot?.business?.products?.length
    ?? setupState.product_count
    ?? 0;
  if (!ascAvailable && setupState.has_shopify && productCount >= 5) {
    notes.push({
      key: "no_catalog",
      severity: "info",
      title: "Catalog isn't synced — limiting your portfolio to manual campaigns",
      detail: `You have ${productCount} products on Shopify but no Meta catalog synced, so this and future plans run as manual campaigns instead of Advantage+ Shopping (ASC). ASC lets Meta auto-pick which product to show each viewer with dynamic creative — for ecom DTC under $50k/mo with a real product range, it typically beats manual by 15-30% on CPA. Syncing your catalog is a one-step setup that unlocks ASC for every future campaign across your portfolio.`,
    });
  }

  return notes;
}
