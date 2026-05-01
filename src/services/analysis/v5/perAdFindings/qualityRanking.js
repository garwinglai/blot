/**
 * v5 Phase F — Per-ad finding: Meta quality / engagement / conversion ranking.
 *
 * Reads Meta's three native ranking signals (per ad insights):
 *   - quality_ranking      — vs ads competing for same audience
 *   - engagement_rate_ranking
 *   - conversion_rate_ranking
 *
 * Each is one of: above_average | average | below_average | below_average_35 |
 * below_average_20 | below_average_10. Below_average* on any axis is a fatigue
 * / fit signal worth surfacing.
 *
 * Per master §12 hybrid per-ad findings — surfaces in result.per_ad_findings,
 * not result.findings. Recommendation is creative-level (rotation), not a
 * kill, since rankings update slowly and a single cycle below_average can
 * recover with refresh.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §12 + Meta Ad Insights API ranking docs
 *         | confidence: HIGH (Meta enum values are documented exactly).
 */

export const findingType = "quality_ranking";

const BELOW_RANKINGS = new Set([
  "below_average",
  "below_average_35",
  "below_average_20",
  "below_average_10",
]);

function isBelow(rank) {
  return rank && BELOW_RANKINGS.has(rank);
}

export function evaluate({ observed } = {}) {
  if (!observed?.perAd?.length) return [];
  const out = [];
  for (const ad of observed.perAd) {
    const flagged = [];
    if (isBelow(ad.quality_ranking)) flagged.push(`quality=${ad.quality_ranking}`);
    if (isBelow(ad.engagement_rate_ranking)) flagged.push(`engagement=${ad.engagement_rate_ranking}`);
    if (isBelow(ad.conversion_rate_ranking)) flagged.push(`conversion=${ad.conversion_rate_ranking}`);
    if (!flagged.length) continue;

    const severity = flagged.length >= 2 ? "warn" : "info";
    out.push({
      finding_type: findingType,
      ad_id: ad.ad_id,
      severity,
      summary: "Meta rates this ad below average against competing ads in the same auction.",
      trigger_rule: flagged.join(" + "),
      recommendation: { action_type: "creative_rotation", entity_type: "ad", entity_id: ad.ad_id },
    });
  }
  return out;
}
