/**
 * audienceStrategy — 2026 Advantage+ audience architecture.
 *
 * This file replaces the pre-2024 tier-based logic (cold / lookalike /
 * retargeting ad sets with match-count tiers). Phase 4's plan layer owns
 * structural decisions now; this module produces the raw targeting shape
 * for a given ad set role (prospecting or retention) against Phase 3's
 * derived audience objects.
 *
 * What's GONE:
 *   - assessLookalikeViability / assessRetargetingViability — tier logic
 *     replaced by Phase 2's computeAdSetCount quality veto.
 *   - "audience signal tier" concept entirely.
 *   - Separate cold / lookalike / retargeting ad sets — replaced by single
 *     prospecting ad set with Advantage+ Audience + signals + exclusions.
 *
 * What's HERE:
 *   - buildAudienceArchitecture() — single entry point producing per-ad-set
 *     targeting shape for Phase 4 builders. Internally delegates to the
 *     shared helpers in src/lib/ads/plan/helpers/buildTargeting.js.
 *   - shouldExcludeExistingCustomers() — still a useful independent primitive;
 *     preserved.
 *   - buildAudienceConfig() — DEPRECATED LEGACY EXPORT. Adapter shim that
 *     produces the old config shape from the new architecture. Kept so
 *     legacy callers (plans/[id]/route.js, detectCascadedChanges) keep
 *     running during the transition. Delete after Phase 7 wiring lands.
 */

import {
  buildProspectingTargeting,
  buildRetentionTargeting,
} from "@/lib/ads/plan/helpers/buildTargeting";

/**
 * Build audience targeting for a single ad set based on its role.
 * Pure function — does not decide ad set COUNT (that's Phase 2.7's
 * computeAdSetCount); it only produces targeting GIVEN the role.
 *
 * @param {Object} params
 * @param {"prospecting"|"retention"} params.adSetRole
 * @param {Object|null} params.customerListAudiences — Phase 3 audience IDs + metadata
 * @param {Object} params.geo — Intake geo
 * @returns {Object} targeting fragment (geo + custom_audiences + excluded)
 */
export function buildAudienceArchitecture({ adSetRole, customerListAudiences, geo, pixelId = null }) {
  if (adSetRole === "retention") {
    // pixelId is the fallback audience: the people who visited, when nobody uploaded a
    // customer list. See buildRetentionTargeting.
    return buildRetentionTargeting({ geo, audiences: customerListAudiences, pixelId });
  }
  return buildProspectingTargeting({ geo, audiences: customerListAudiences });
}

/**
 * Automatic exclusion rule — exclude existing customers from prospecting
 * whenever we have their list or a verified pixel that identifies them.
 * Phase 4 builders use this indirectly via buildProspectingTargeting, which
 * always excludes past customers when the audience ID is present.
 *
 * @param {Object} params
 * @param {boolean} params.hasCustomerList
 * @param {boolean} params.hasVerifiedPixel
 * @returns {boolean}
 */
export function shouldExcludeExistingCustomers({ hasCustomerList, hasVerifiedPixel }) {
  return !!(hasCustomerList || hasVerifiedPixel);
}


// ─────────────────────────────────────────────────────────────────────────
// LEGACY SHIMS — slated for removal after Phase 7 wiring replaces callers.
// ─────────────────────────────────────────────────────────────────────────

/**
 * @deprecated Replaced by buildAudienceArchitecture. This shim maps the new
 * architecture into the legacy config shape so pre-Phase-4 callers (the
 * plans API route, detectCascadedChanges) continue to work until Phase 7
 * updates them.
 *
 * The old shape was { lookalike, retargeting, excludeExistingCustomers, ... }.
 * The new architecture doesn't have "tiers" — it just has audience IDs used
 * as Advantage+ signals. The shim returns sane defaults that match the old
 * shape but don't drive real tier logic anywhere.
 *
 * @param {Object} params — legacy signature
 * @returns {Object} legacy-shaped audience config
 */
export function buildAudienceConfig({
  customerList,
  geo,
  hasPixel,
  retargetingPool,
  resolvedPixel,
  audiencePriorities,
} = {}) {
  const hasVerifiedPixel = !!resolvedPixel?.id;
  const excludeExisting = shouldExcludeExistingCustomers({
    hasCustomerList: !!customerList?.audienceId,
    hasVerifiedPixel,
  });
  return {
    geo: geo || { country: "US", states: [] },
    // Legacy shape — no tier logic. Fixed defaults so callers that read
    // these fields get something structurally valid but not tier-driven.
    lookalike: { viable: false, tier: "skip", matchCount: customerList?.matchCount ?? null },
    retargeting: {
      eligible: false,
      poolSize: retargetingPool?.approximateCount ?? 0,
      budgetPct: 0,
      audienceId: retargetingPool?.audienceId || null,
    },
    hasPixel: hasPixel || false,
    resolvedPixel: resolvedPixel || null,
    excludeExistingCustomers: excludeExisting,
    customerListAudienceId: customerList?.audienceId || null,
    preferredAudienceType: Array.isArray(audiencePriorities) && audiencePriorities.length > 0
      ? audiencePriorities[0].audience_type
      : null,
    audiencePriorities: audiencePriorities || [],
  };
}

/**
 * @deprecated Phase 2.7's match-rate veto replaces tier-based viability.
 * Preserved as a no-op shim until callers are updated. Always returns
 * "skip" — callers treating this as an indicator should migrate to
 * reading plan_data.cohort.ad_set_count_decision instead.
 */
export function assessLookalikeViability(_matchCount) {
  return { viable: false, tier: "skip", matchCount: null };
}

/**
 * @deprecated Retargeting as a separate ad set is gone in the 2026 model —
 * Advantage+ Audience expansion replaces it. Preserved as a no-op shim.
 */
export function assessRetargetingViability(_poolSize) {
  return { eligible: false, poolSize: 0, budgetPct: 0 };
}
