/**
 * Archetype: COLD_LAUNCH
 *
 * Pure cold acquisition for new accounts: no audience signals (no LAL seed,
 * no exclusion list — we don't have one), no past pixel signal to lean on.
 * 1 ad set, broad targeting, conservative ad count, deeper optimization-
 * event fallback (LINK_CLICK is acceptable when pixel is virgin).
 *
 * Eligibility: cohort is empty/tiny AND pixel has no recent purchase events
 * (or no Meta integration at all). New ecom launches, fresh ad accounts,
 * accounts where the prior path-A hasn't completed any campaign yet.
 *
 * The deeper LINK_CLICK fallback is the key differentiator from
 * BROAD_ACQUISITION: when a pixel has < 50 purchases over 28 days, optimizing
 * directly for PURCHASE produces unreliable delivery. LINK_CLICK lets the
 * pixel "warm up" while still pursuing relevant traffic. computeOptimization-
 * EventCascade already handles this signal-aware fallback.
 */

const COHORT_TINY_THRESHOLD = 100;
const PIXEL_VIRGIN_PURCHASE_THRESHOLD = 50;

const coldLaunch = {
  name: "COLD_LAUNCH",
  display_name: "Cold launch (no audience signals, virgin pixel)",

  /**
   * Eligible when EITHER (cohort missing or tiny) AND (pixel virgin or
   * absent). Both gates failing → not the right archetype.
   *
   * @param {Object} inputs
   * @returns {{ fit: number, eligible: boolean, reasoning: string }}
   */
  applicability(inputs) {
    const cohortTiny = inputs.cohort_size == null || inputs.cohort_size < COHORT_TINY_THRESHOLD;
    const pixelVirgin =
      !inputs.has_meta_pixel ||
      inputs.pixel_purchase_events_28d == null ||
      inputs.pixel_purchase_events_28d < PIXEL_VIRGIN_PURCHASE_THRESHOLD;

    if (!cohortTiny || !pixelVirgin) {
      return {
        fit: 0,
        eligible: false,
        reasoning: `Not a cold launch: cohort=${inputs.cohort_size ?? "unknown"}, pixel events=${inputs.pixel_purchase_events_28d ?? "unknown"}.`,
      };
    }

    const reasonParts = [];
    if (cohortTiny) reasonParts.push(`cohort ${inputs.cohort_size ?? 0} below ${COHORT_TINY_THRESHOLD}`);
    if (pixelVirgin) {
      reasonParts.push(
        !inputs.has_meta_pixel
          ? "no pixel connected"
          : `pixel ${inputs.pixel_purchase_events_28d ?? 0} purchases in 28d (below ${PIXEL_VIRGIN_PURCHASE_THRESHOLD})`,
      );
    }

    return {
      fit: 0.85,
      eligible: true,
      reasoning: `Cold launch fits: ${reasonParts.join("; ")}. Run broad with deeper opt-event fallback.`,
    };
  },

  spec: {
    ad_set_count: 1,
    audience_signal_strategy: "NONE",
    optimization_event_cascade: ["PURCHASE", "INITIATE_CHECKOUT", "ADD_TO_CART", "VIEW_CONTENT", "LINK_CLICK"],
    ads_per_ad_set_range: [10, 15],
    budget_split_pct: null,
    retention_eligible: false,
  },

  kill_rules: {
    grace_period_days: 5,
    ad_level: { spend_multiplier_no_conversion: 4.0, after_grace: true, action: "pause" },
    creative_refresh: { frequency_threshold: 3.5, action: "refresh" },
    ad_set_level: { no_conversion_after_days: 10, multiplier: 2.0, action: "review" },
  },
  refresh_cadence_days: 10,

  citations: [
    "Meta: Pixel learning phase and signal density requirements",
    "Meta: Optimization event selection when conversions are sparse",
    "Meta: Advantage+ Audience for cold acquisition",
  ],

  last_meta_review: "2026-05-07",
  meta_best_practice_version: "2026-Q2",
};

export default coldLaunch;
