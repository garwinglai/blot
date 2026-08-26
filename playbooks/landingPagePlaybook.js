/**
 * Landing page playbook — load time, mobile, CTA rules for landing page health.
 *
 * Sources:
 * - Portent: 4.42% avg CVR drop per second (seconds 0-5), then 2.11%/s for 5-9s
 *   (portent.com/blog/analytics/research-site-speed-hurting-everyones-revenue.htm)
 * - Statista 2025: ~85% mobile traffic share
 * - Google Core Web Vitals: LCP good < 2.5s, needs improvement < 4s, poor > 4s
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-03-28",
  nextReviewDue: "2026-06-28",
  sources: [
    { name: "Portent", url: "https://portent.com/blog/analytics/research-site-speed-hurting-everyones-revenue.htm", accessed: "2026-03-28" },
    { name: "Statista", url: "https://www.statista.com/topics/779/mobile-internet/", accessed: "2026-03-28" },
    { name: "Google Web.dev", url: "https://web.dev/lcp/", accessed: "2026-03-28" },
  ],
  valuesToVerify: ["LANDING_PAGE_THRESHOLDS"],
};

export const LANDING_PAGE_THRESHOLDS = {
  LOAD_TIME_FLAG_S: 3,       // > 3s = flag (aligns with Google LCP "needs improvement")
  LOAD_TIME_CRITICAL_S: 5,   // > 5s = critical
  CONVERSION_LOSS_PER_SECOND: 4.42, // 4.42% avg CVR drop per second (Portent, seconds 0-5)
  MOBILE_TRAFFIC_PCT: 85,    // Percentage of traffic from mobile (Statista 2025)
};

/**
 * Assess landing page load time severity.
 * @param {number} seconds - Page load time in seconds
 * @returns {"ok"|"flag"|"critical"}
 */
export function assessLoadTime(seconds) {
  if (seconds == null || seconds <= 0) return "ok";
  if (seconds >= LANDING_PAGE_THRESHOLDS.LOAD_TIME_CRITICAL_S) return "critical";
  if (seconds >= LANDING_PAGE_THRESHOLDS.LOAD_TIME_FLAG_S) return "flag";
  return "ok";
}
