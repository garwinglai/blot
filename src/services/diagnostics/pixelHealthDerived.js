/**
 * v5 Phase F — D1: Pixel health derived from LPV/outbound_click ratio.
 *
 * Master §17 (verbatim): "derived heuristic v1: LPV/outbound_click ratio.
 * <50% = 'may not be firing reliably,' <30% = 'likely broken/blocked.'
 * Real Meta diagnostic API integration deferred to v1.1+."
 *
 * Pure function — receives observed counts (no DB read here, the cron-side
 * runForPlan.js is responsible for fetching the window). Cache is in the
 * caller for now since the same window read is the cache key, not a URL.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §17 | confidence: HIGH.
 */

const RATIO_RELIABLE = 0.5;
const RATIO_LIKELY_BROKEN = 0.3;
const MIN_OUTBOUND_CLICKS_FOR_VERDICT = 50; // Source: master §6 LPV CI floor analog | confidence: MEDIUM

export function evaluate({ landingPageViews, outboundClicks } = {}) {
  const clicks = Number(outboundClicks || 0);
  if (clicks < MIN_OUTBOUND_CLICKS_FOR_VERDICT) {
    return { status: "insufficient_signal", ratio: null, outbound_clicks: clicks };
  }
  const ratio = Number(landingPageViews || 0) / clicks;
  let status;
  if (ratio < RATIO_LIKELY_BROKEN) status = "likely_broken";
  else if (ratio < RATIO_RELIABLE) status = "may_not_fire_reliably";
  else status = "ok";

  return { status, ratio, outbound_clicks: clicks, landing_page_views: Number(landingPageViews || 0) };
}
