/**
 * Segment efficiency playbook — CPA threshold rules for breakdown analysis.
 * Compares per-segment CPA against user's break-even CPA or campaign average.
 *
 * Sources:
 * - ROASPIG (2026): Meta Ads segment optimization thresholds
 * - Meta Help Center: 50 conversions to exit learning
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-03-27",
  nextReviewDue: "2026-06-27",
  sources: [
    { name: "ROASPIG", url: "https://roaspig.com/blog/meta-ads-optimization", accessed: "2026-03-27" },
    { name: "Meta Help Center", url: "https://www.facebook.com/business/help/112167992830700", accessed: "2026-03-27" },
  ],
  valuesToVerify: ["SEGMENT_THRESHOLDS"],
};

export const SEGMENT_THRESHOLDS = {
  WATCH_MULTIPLIER: 1.5,    // CPA > 1.5x reference = watch
  CRITICAL_MULTIPLIER: 3.0, // CPA > 3x reference = critical
  EFFICIENT_MULTIPLIER: 0.5, // CPA < 0.5x reference = high-performing
  MIN_CONVERSIONS: 50,      // Minimum conversions per segment for reliable data
  MIN_IMPRESSIONS: 5000,    // Minimum impressions per segment
};

/**
 * Classify a segment's CPA relative to a reference (break-even or campaign avg).
 * @param {number} segmentCPA - Segment CPA in cents
 * @param {number} referenceCPA - Reference CPA in cents (break-even or campaign avg)
 * @returns {"efficient"|"normal"|"watch"|"critical"}
 */
export function classifySegmentCPA(segmentCPA, referenceCPA) {
  if (!referenceCPA || referenceCPA <= 0 || segmentCPA == null) return "normal";
  const ratio = segmentCPA / referenceCPA;
  if (ratio >= SEGMENT_THRESHOLDS.CRITICAL_MULTIPLIER) return "critical";
  if (ratio >= SEGMENT_THRESHOLDS.WATCH_MULTIPLIER) return "watch";
  if (ratio <= SEGMENT_THRESHOLDS.EFFICIENT_MULTIPLIER) return "efficient";
  return "normal";
}

/**
 * Check if a segment has enough data for reliable analysis.
 * @param {number} conversions
 * @param {number} impressions
 * @returns {boolean}
 */
export function hasMinimumData(conversions, impressions) {
  return (
    conversions >= SEGMENT_THRESHOLDS.MIN_CONVERSIONS &&
    impressions >= SEGMENT_THRESHOLDS.MIN_IMPRESSIONS
  );
}
