/**
 * ledgerRevert — turn one edit-ledger row back into the plan_data write that
 * restores its baseline value (the per-row Undo on EditLedgerCard).
 *
 * The ledger stores DISPLAY strings (from → to), not raw values, so undo reads
 * the baseline plan_data snapshot the ledger carries (mergeLedger captured it)
 * and feeds the baseline value back through the SAME transforms the manual brief
 * editors use. That produces a byte-identical write, and once the field is back
 * to baseline the server's mergeLedger dedupe drops the row automatically — no
 * separate "remove entry" call needed.
 *
 * Fan-out fields (region, per-ad-set) rebuild against the CURRENT plan, not the
 * baseline, so an undo never clobbers an ad set added/removed after the edit.
 */

import {
  buildGeoUpdate,
  planToRegionIntent,
  adSetToRegionIntent,
  buildObjectiveUpdate,
  buildAovUpdate,
  buildMarginUpdate,
  buildBudgetLevelUpdate,
  buildBidStrategyUpdate,
  buildDestinationUpdate,
} from "@/lib/ads/plan/planEditTransforms";
import {
  buildAdSetOptimizationEventUpdate,
  buildAdSetBudgetUpdate,
  buildAdSetDestinationUpdate,
  buildAdSetGeoUpdate,
  buildAdSetAudienceUpdate,
  buildAdSetInterestsUpdate,
  buildAdSetPlacementsUpdate,
  buildAdSetLanguagesUpdate,
  buildAdSetAttributionUpdate,
  PLACEMENT_PLATFORMS,
} from "@/lib/ads/plan/adSetEditTransforms";
import { ATTRIBUTION_DEFAULT } from "@/lib/ads/plan/attributionPresets";
import { getAdSetsFromPlan } from "@/lib/ads/draft";

/** Rebuild the { platform: [positions] } map from an ad set's stored targeting. */
function extractPositions(t = {}) {
  const out = {};
  for (const p of PLACEMENT_PLATFORMS) {
    const key = `${p}_positions`;
    if (Array.isArray(t?.[key]) && t[key].length) out[p] = t[key];
  }
  return out;
}

// Plan-level reverts, keyed by ledger field. Each reads the baseline plan_data
// (B) and, where the write fans out across ad sets, the current plan (P). The
// `regenerate` flags mirror the manual brief editors (mostly none; objective
// refreshes the goal rationale). Returns { updates, regenerate? }.
const PLAN_REVERT = {
  budget: (B) => ({
    updates: {
      budget_period: B.budget_period ?? "daily",
      daily_budget_cents: B.daily_budget_cents ?? null,
      lifetime_budget_cents: B.lifetime_budget_cents ?? null,
      budget_cents: B.budget_cents ?? null,
    },
  }),
  budget_control: (B, P) => ({
    updates: buildBudgetLevelUpdate(
      P,
      (B?.campaigns?.[0]?.budget_level || B?.budget_level) === "adset" ? "adset" : "campaign",
    ),
  }),
  duration: (B) => ({ updates: { schedule: { duration_days: B.schedule?.duration_days ?? 14 } } }),
  objective: (B, P) => ({ updates: buildObjectiveUpdate(P, B.objective ?? "SALES"), regenerate: ["goal"] }),
  margin: (B) => ({ updates: buildMarginUpdate(B.margin_percent ?? null) }),
  price: (B) => ({ updates: { price_cents: B.price_cents ?? null } }),
  aov: (B) => ({ updates: buildAovUpdate(B.aov_cents ?? null) }),
  region: (B, P) => ({ updates: buildGeoUpdate(P, planToRegionIntent(B)) }),
  lead_destination: (B, P) => ({ updates: buildDestinationUpdate(P, B.lead_conversion_location) }),
  spend_cap: (B) => ({ updates: { spend_cap_cents: B.spend_cap_cents ?? null } }),
  bid_strategy: (B, P) => ({
    updates: buildBidStrategyUpdate(
      P,
      B?.campaigns?.[0]?.bid_strategy || B?.bid_strategy || "LOWEST_COST_WITHOUT_CAP",
      B?.campaigns?.[0]?.bid_amount_cents ?? B?.bid_amount_cents ?? null,
    ),
  }),
  audience_type: (B) => ({ updates: { audience: { type: B.audience?.type ?? null } } }),
};

// Per-ad-set reverts, keyed by the field base (before the `#index`). Each reads
// the baseline ad set (a) and writes against the current plan (P) at index i.
const AD_SET_REVERT = {
  optimization_event: (a, P, i) => buildAdSetOptimizationEventUpdate(P, i, a.optimization_event ?? null),
  budget: (a, P, i) => buildAdSetBudgetUpdate(P, i, a.budget_cents ?? 0),
  destination: (a, P, i) =>
    buildAdSetDestinationUpdate(
      P,
      i,
      a.conversion_location || (a.destination_type === "ON_AD" ? "INSTANT_FORM" : "WEBSITE"),
      a.landing_url || null,
    ),
  geo: (a, P, i) => buildAdSetGeoUpdate(P, i, adSetToRegionIntent(a)),
  audience: (a, P, i) =>
    buildAdSetAudienceUpdate(P, i, {
      advantage: !!a?.targeting?.advantage_audience,
      ageMin: a?.targeting?.age_min,
      ageMax: a?.targeting?.age_max,
      genders: a?.targeting?.genders || [],
    }),
  interests: (a, P, i) => buildAdSetInterestsUpdate(P, i, a?.targeting?.interests || []),
  placements: (a, P, i) =>
    buildAdSetPlacementsUpdate(P, i, {
      automatic: !(a?.targeting?.publisher_platforms || []).length,
      platforms: a?.targeting?.publisher_platforms || [],
      positions: extractPositions(a?.targeting),
    }),
  languages: (a, P, i) => buildAdSetLanguagesUpdate(P, i, a?.targeting?.locales || []),
  attribution: (a, P, i) => buildAdSetAttributionUpdate(P, i, a?.attribution_window || ATTRIBUTION_DEFAULT),
};

/**
 * Build the plan_data write that reverts one ledger row to its baseline.
 * @param {{field: string}} entry - the ledger row (field is "budget" or "geo#1")
 * @param {Object} baseline - plan_data snapshot from before the ledger's edits
 * @param {Object} currentPlan - the plan_data as it stands now (for fan-out)
 * @returns {{ updates: Object, regenerate: string[] } | null}
 */
export function buildLedgerRevert(entry, baseline, currentPlan) {
  if (!entry?.field || !baseline || !currentPlan) return null;

  const hash = entry.field.indexOf("#");
  if (hash === -1) {
    const fn = PLAN_REVERT[entry.field];
    if (!fn) return null;
    const { updates, regenerate } = fn(baseline, currentPlan);
    return { updates, regenerate: regenerate || [] };
  }

  const base = entry.field.slice(0, hash);
  const idx = Number(entry.field.slice(hash + 1));
  const fn = AD_SET_REVERT[base];
  if (!fn || !Number.isInteger(idx)) return null;
  const adSet = getAdSetsFromPlan(baseline)[idx];
  if (!adSet) return null;
  return { updates: fn(adSet, currentPlan, idx), regenerate: [] };
}
