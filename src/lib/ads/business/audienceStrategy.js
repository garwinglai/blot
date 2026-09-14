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

// ─────────────────────────────────────────────────────────────────────────
// LEGACY SHIMS — slated for removal after Phase 7 wiring replaces callers.
// ─────────────────────────────────────────────────────────────────────────

