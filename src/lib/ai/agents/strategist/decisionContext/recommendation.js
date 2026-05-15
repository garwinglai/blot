/**
 * Build the `recommendation` block of decision_context — Blot's strategist
 * brief. NOT just "what's possible"; this is "what Blot recommends, what
 * upgrade paths unlock more, what we explicitly chose not to do".
 *
 * The LLM articulates this; it does not generate it.
 *
 * Three components:
 *   - primary_path: the campaign Blot would run with current state
 *   - upgrade_paths: changes the user could make to unlock better outcomes
 *   - restraint_reasons: things Blot considered and explicitly rejected
 *
 * Pure synchronous read.
 */

import { META_MIN_AUDIENCE_FOR_RETENTION } from "@/lib/audiences/state";

// Source of truth lives in @/lib/audiences/state.
const MIN_AUDIENCE_FOR_RETENTION = META_MIN_AUDIENCE_FOR_RETENTION;

/**
 * @param {Object} args
 * @param {Object} args.currentState - from currentState.js
 * @param {Object} args.feasibility - from feasibility.js
 * @returns {Object} recommendation block
 */
export function buildRecommendation({ currentState, feasibility }) {
  const primary = buildPrimaryPath({ currentState, feasibility });
  const upgrades = buildUpgradePaths({ currentState, feasibility, primary });
  const restraints = buildRestraintReasons({ currentState, feasibility, primary });

  return {
    primary_path: primary,
    upgrade_paths: upgrades,
    restraint_reasons: restraints,
  };
}

// ── Primary path ────────────────────────────────────────────────────────

function buildPrimaryPath({ currentState, feasibility }) {
  const breakEvenCpa = currentState?.product?.break_even_cpa_cents;
  const targetCpa = currentState?.product?.target_cpa_cents;

  // Pick the optimization event: the highest-tier event whose pixel volume is
  // sufficient AND whose budget supports at least 1 ad set above the floor.
  const eventPriority = ["PURCHASE", "INITIATE_CHECKOUT", "ADD_TO_CART", "VIEW_CONTENT"];
  let chosenEvent = null;
  let chosenSlot = null;
  for (const evt of eventPriority) {
    const slot = feasibility?.sustainable_ad_set_counts?.[evt];
    if (!slot) continue;
    if (slot.count >= 1 && slot.pixel_volume_sufficient) {
      chosenEvent = evt;
      chosenSlot = slot;
      break;
    }
  }
  // Fall back: pick the event with the highest pixel volume that the budget
  // supports at all, even if pixel_volume_sufficient is false. This surfaces
  // a "we'll try, but pixel is thin" warning rather than refusing.
  if (!chosenEvent) {
    for (const evt of eventPriority) {
      const slot = feasibility?.sustainable_ad_set_counts?.[evt];
      if (slot?.count >= 1) {
        chosenEvent = evt;
        chosenSlot = slot;
        break;
      }
    }
  }
  // Last-resort fallback: even when no event has count>=1 (e.g., pixel has
  // zero events AND budget can't sustain the projected CPA at the learning
  // floor), still generate a plan rather than blocking. Default to PURCHASE
  // (the user's intended objective) with adSetCount=1. The recommendations
  // card surfaces INFO/SOFT flags about pixel maturity + budget feasibility
  // so the user understands the campaign will enter learning blind.
  //
  // Rationale: Blot's bar is "outperform agencies on strategy." Agencies
  // launch unprofitable test flights every day to build pixel signal; Blot
  // should be able to do the same when the user explicitly wants to. We
  // make this a chooser-level decision, not a system-level block.
  let lastResortFallbackFired = false;
  if (!chosenEvent) {
    chosenEvent = "PURCHASE";
    chosenSlot = feasibility?.sustainable_ad_set_counts?.PURCHASE || {
      count: 0,
      min_daily_cents: null,
      pixel_event_volume_28d: 0,
      pixel_volume_sufficient: false,
      cost_per_event_used_cents: null,
      cost_per_event_source: null,
      cost_per_event_confidence: "low",
      cost_per_event_range: null,
    };
    lastResortFallbackFired = true;
  }

  // Ad set count: max 1 for now (single-ad-set archetypes). Multi-ad-set
  // (cold + retention) only when retention_ad_set_viable AND budget supports both.
  // Last-resort fallback forces 1 ad set so the plan generates with thin
  // signal rather than returning no_viable_path.
  const adSetCount = lastResortFallbackFired ? 1 : (chosenEvent ? Math.min(chosenSlot.count, 1) : 0);

  // Delivery type: ASC requires catalog. Default to MANUAL_CBO_ADVANTAGE_AUDIENCE
  // for Sales (modern Meta default). MANUAL_ABO if multi-ad-set with split budgets.
  const deliveryType = feasibility?.asc_available
    ? "ADVANTAGE_PLUS_SHOPPING"
    : "MANUAL_CBO_ADVANTAGE_AUDIENCE";

  // Reasoning — what drove the picks
  const reasoning = chosenEvent
    ? composePrimaryReasoning({ chosenEvent, chosenSlot, currentState, feasibility })
    : "No optimization event has both budget support AND pixel volume. Strategist must request user adjust budget OR raise pixel quality before generating a plan.";

  // Expected outcome — drawn from the chosen slot's projection
  const expectedOutcome = chosenSlot?.cost_per_event_used_cents != null
    ? {
        projected_cpa_cents: chosenSlot.cost_per_event_used_cents,
        range: chosenSlot.cost_per_event_range,
        source: chosenSlot.cost_per_event_source,
        confidence: chosenSlot.cost_per_event_confidence,
      }
    : null;

  const profitable = (expectedOutcome?.projected_cpa_cents != null && breakEvenCpa != null)
    ? expectedOutcome.projected_cpa_cents <= breakEvenCpa
    : null;

  return {
    campaign_structure: adSetCount === 0
      ? "no_viable_path"
      : adSetCount === 1
        ? "single_ad_set_advantage_plus_audience"
        : "multi_ad_set_prospecting_plus_retention",
    delivery_type: deliveryType,
    optimization_event: chosenEvent,
    ad_set_count: adSetCount,
    reasoning,
    expected_outcome: expectedOutcome,
    profitable_at_target: profitable,
    target_cpa_cents: targetCpa,
    break_even_cpa_cents: breakEvenCpa,
  };
}

function composePrimaryReasoning({ chosenEvent, chosenSlot, currentState, feasibility }) {
  const userDaily = currentState?.budget_intent?.stated_daily_cents;
  const eventVolume = chosenSlot.pixel_event_volume_28d;
  const minDailyDollars = (chosenSlot.min_daily_cents / 100).toFixed(0);
  const userDailyDollars = userDaily != null ? (userDaily / 100).toFixed(0) : "?";
  const adSetWord = chosenSlot.count === 1 ? "1 ad set" : `${chosenSlot.count} ad sets`;
  const ascNote = feasibility?.asc_available
    ? "Catalog synced — recommending Advantage+ Shopping (Meta auto-picks products + creative per user)."
    : "No Meta product catalog synced — using Manual Sales with Advantage+ Audience expansion.";
  return `Optimization on ${chosenEvent}: pixel has ${eventVolume} ${chosenEvent.toLowerCase().replace("_", " ")} events in 28d. Budget $${userDailyDollars}/day sustains ${adSetWord} above Meta's learning floor ($${minDailyDollars}/day per set). ${ascNote}`;
}

// ── Upgrade paths ───────────────────────────────────────────────────────

function buildUpgradePaths({ currentState, feasibility, primary }) {
  const paths = [];

  // ── Upgrade 1: Bump budget to unlock PURCHASE optimization ──────────
  // Fires when primary picked a non-PURCHASE event because budget can't sustain
  // PURCHASE optimization, AND pixel actually has purchase events.
  const purchaseSlot = feasibility?.sustainable_ad_set_counts?.PURCHASE;
  if (primary?.optimization_event && primary.optimization_event !== "PURCHASE"
      && purchaseSlot
      && purchaseSlot.pixel_event_volume_28d >= 10
      && purchaseSlot.min_daily_cents != null
      && purchaseSlot.count === 0) {
    const minPurchaseDailyDollars = Math.ceil(purchaseSlot.min_daily_cents / 100);
    paths.push({
      change: `Increase daily budget to $${minPurchaseDailyDollars}+`,
      unlocks: "PURCHASE optimization (more direct revenue signal)",
      why_it_matters: "PURCHASE-optimized campaigns typically beat upstream-event optimization by 15-25% on actual CPA because Meta optimizes on the conversion that pays you, not a midfunnel proxy.",
      effort: "user_budget_decision",
      delta: purchaseSlot.cost_per_event_used_cents != null
        ? {
            projected_cpa_cents: purchaseSlot.cost_per_event_used_cents,
            source: purchaseSlot.cost_per_event_source,
          }
        : null,
    });
  }

  // ── Upgrade 2: Sync Meta catalog to unlock Advantage+ Shopping ──────
  if (!feasibility?.asc_available) {
    paths.push({
      change: "Sync Meta product catalog (Shopify integration)",
      unlocks: "Advantage+ Shopping campaigns",
      why_it_matters: "ASC auto-picks which product to show each user with dynamic creative. Typically 15-30% better CPA for ecom DTC under $50k/mo spend (Meta-published case studies).",
      effort: "5_min_oauth",
      cta: "request_catalog_intake_card",
    });
  }

  // ── Upgrade 3: Grow audience for retention ──────────────────────────
  const audienceState = currentState?.audience?.list_state;
  const audienceMatch = currentState?.audience?.meta_match_count;
  const audienceApproximate = currentState?.audience?.is_approximate;
  if (currentState?.audience?.customer_list_choice === "cold_prospecting") {
    paths.push({
      change: "Upload a customer list",
      unlocks: "Past-customer exclusion + Advantage+ Audience seeding",
      why_it_matters: "Excluding past customers from cold prospecting prevents wasted impressions on people who already bought. A 1000+ customer list also unlocks a dedicated retention ad set.",
      effort: "user_upload",
    });
  } else if (
    audienceState === "ready"
    && (audienceMatch == null || audienceMatch < MIN_AUDIENCE_FOR_RETENTION || audienceApproximate)
  ) {
    paths.push({
      change: "Grow customer list to 1000+ matched",
      unlocks: "Dedicated retention ad set",
      why_it_matters: "A retention ad set targets past buyers directly — typically cheaper per conversion than cold prospecting. Below 1,000 matched, Meta hides the exact size and the audience is too small to economically anchor a dedicated ad set.",
      effort: "user_upload",
    });
  }

  // ── Upgrade 4: Pixel quality (if pixel volume is the blocker) ───────
  if (!primary?.expected_outcome
    || (primary?.optimization_event && primary?.optimization_event !== "PURCHASE")) {
    const purchaseVol = currentState?.pixel?.events_28d?.Purchase || 0;
    if (purchaseVol < 10) {
      paths.push({
        change: "Drive more pixel traffic OR improve pixel coverage (CAPI)",
        unlocks: "PURCHASE-tier optimization stability",
        why_it_matters: "Meta needs ~10+ purchase events / 28d to reliably optimize on PURCHASE. Below that, the algorithm learns slowly and CPAs are unstable. Adding CAPI doubles event capture vs browser pixel alone.",
        effort: "engineering",
      });
    }
  }

  return paths;
}

// ── Restraint reasons ───────────────────────────────────────────────────

function buildRestraintReasons({ currentState, feasibility, primary }) {
  const restraints = [];

  // Why we didn't pick PURCHASE optimization
  if (primary?.optimization_event && primary.optimization_event !== "PURCHASE") {
    const purchaseSlot = feasibility?.sustainable_ad_set_counts?.PURCHASE;
    if (purchaseSlot?.pixel_event_volume_28d != null && purchaseSlot.pixel_event_volume_28d < 10) {
      restraints.push({
        not_doing: "PURCHASE optimization",
        reason: `Pixel has ${purchaseSlot.pixel_event_volume_28d} purchase events in 28d (need ≥10 for stable optimization). Meta can't reliably optimize on a signal that thin.`,
      });
    } else if (purchaseSlot?.count === 0) {
      const needed = purchaseSlot.min_daily_cents != null ? `$${Math.ceil(purchaseSlot.min_daily_cents / 100)}/day` : "more daily budget";
      restraints.push({
        not_doing: "PURCHASE optimization",
        reason: `Budget below the ${needed} floor needed to sustain learning at PURCHASE optimization.`,
      });
    }
  }

  // Why we didn't run multi-ad-set
  if (primary?.ad_set_count === 1) {
    const event = primary.optimization_event;
    const slot = feasibility?.sustainable_ad_set_counts?.[event];
    if (slot && slot.count === 1 && currentState?.budget_intent?.stated_daily_cents) {
      restraints.push({
        not_doing: "Multiple ad sets",
        reason: `Budget at ${event} optimization sustains 1 ad set above learning floor; splitting would put each below.`,
      });
    }
  }

  // Why we didn't seed the customer audience into Advantage+ Audience
  if (!feasibility?.lookalike_seedable && currentState?.audience?.customer_list_choice && currentState.audience.customer_list_choice !== "cold_prospecting") {
    // Seed gate now rides on Meta's delivery_status (= audience deliverable).
    // If it failed, Meta itself classified the audience as not usable.
    restraints.push({
      not_doing: "Advantage+ Audience seed",
      reason: "Meta classified the customer audience as not deliverable (likely too small to match the platform's delivery minimum). Without delivery the audience can't be used as a seed either.",
    });
  }

  // Why we didn't run a retention ad set
  if (!feasibility?.retention_ad_set_viable && currentState?.audience?.customer_list_choice && currentState.audience.customer_list_choice !== "cold_prospecting") {
    if (currentState?.audience?.is_approximate) {
      restraints.push({
        not_doing: "Retention ad set",
        reason: "Customer list match count is below Meta's 1,000 disclosure threshold — can't confirm ≥1,000 matched required for a separate retention ad set to deliver economically.",
      });
    } else if ((currentState?.audience?.meta_match_count ?? 0) < MIN_AUDIENCE_FOR_RETENTION) {
      restraints.push({
        not_doing: "Retention ad set",
        reason: `Need ≥${MIN_AUDIENCE_FOR_RETENTION} matched for retention to be economically meaningful; current list has ${currentState.audience.meta_match_count ?? 0}.`,
      });
    }
  }

  // Why we didn't use Advantage+ Shopping
  if (primary?.delivery_type !== "ADVANTAGE_PLUS_SHOPPING" && !feasibility?.asc_available) {
    restraints.push({
      not_doing: "Advantage+ Shopping (ASC)",
      reason: "No Meta product catalog synced. ASC requires a catalog to auto-pick products. Use the catalog upgrade path to enable.",
    });
  }

  return restraints;
}
