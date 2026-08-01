/**
 * Feature flag for the unified creative build (BLOT-ADAPTIVE-CAMPAIGN-BUILD.md §5).
 *
 * ON routes the generate-all gear through buildCohortCreatives — bounded-concurrency
 * fan-out, per-box provided-image modes, and NO pre-approved-seed requirement (it
 * builds the first ads too). It is the one-shot: a single chat confirmation emits
 * the plan brief, seeds the ad boxes from the agreed angles, and builds every
 * creative — no separate "Build the ads" step, no creative-phase conversation.
 *
 * DEFAULT ON (2026-07-02) — the one-shot is dogfood-validated and is now the live
 * flow for everyone. This is a one-line kill switch mirroring
 * ADAPTIVE_STRATEGIST_ENABLED: set UNIFIED_CREATIVE_BUILD_ENABLED="false" to force
 * the legacy two-step (propose_plan_document → "Build the ads" → creative-phase
 * conversation), which stays as the fallback until the two-step code is deleted.
 */
export function isUnifiedCreativeBuildEnabled() {
  return process.env.UNIFIED_CREATIVE_BUILD_ENABLED !== "false";
}

/**
 * Feature flag for build-time CAROUSEL generation (Slice 6).
 *
 * ON lets buildCohortCreatives generate a multi-card carousel for a box whose
 * angle recommends `carousel` — N distinct card images from the product seed,
 * assembled into `cards[]`. This is what flips `carouselGenEnabled` in the
 * format decider's eligibility gate: with it on, the decider can auto-build a
 * carousel at plan time instead of only recommending it.
 *
 * DEFAULT OFF — ships dark. The generator is new + spends extra image credits
 * (N cards per box), so flip CAROUSEL_GEN_ENABLED="true" once verified in-app.
 */
export function isCarouselGenEnabled() {
  return process.env.CAROUSEL_GEN_ENABLED === "true";
}
