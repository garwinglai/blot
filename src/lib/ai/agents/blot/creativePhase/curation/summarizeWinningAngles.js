/**
 * Fold `product_learnings` rows into a compact prompt block.
 *
 * Each row carries winning_angles[], losing_angles[], creative_insights{},
 * blot_assessment + blot_next_recommendation strings. Across multiple past
 * campaigns we deduplicate, weight by recency, and surface the top signals.
 *
 * Returns null when no learnings exist — empty array on first campaign is
 * the normal "no past data" state; do not fabricate.
 */

const RECENT_WEIGHT_BOOST = 1.5;

export function summarizeWinningAngles(learnings) {
  if (!Array.isArray(learnings) || learnings.length === 0) return null;

  const sorted = [...learnings].sort((a, b) =>
    new Date(b.created_at || 0) - new Date(a.created_at || 0),
  );

  const winning = countWeighted(sorted, "winning_angles");
  const losing = countWeighted(sorted, "losing_angles");

  const insights = [];
  const seen = new Set();
  for (const row of sorted) {
    const ci = row?.creative_insights;
    if (!ci) continue;
    const lines = flattenInsights(ci);
    for (const line of lines) {
      const key = line.toLowerCase().trim();
      if (seen.has(key)) continue;
      seen.add(key);
      insights.push(line);
      if (insights.length >= 8) break;
    }
    if (insights.length >= 8) break;
  }

  const recommendations = sorted
    .map((r) => r.blot_next_recommendation)
    .filter((s) => typeof s === "string" && s.trim().length > 0)
    .slice(0, 3);

  return {
    winning_angles: topN(winning, 5),
    losing_angles: topN(losing, 5),
    creative_insights: insights,
    blot_recommendations: recommendations,
    campaign_count: learnings.length,
  };
}

function countWeighted(rows, field) {
  const counts = new Map();
  for (let i = 0; i < rows.length; i++) {
    const weight = i === 0 ? RECENT_WEIGHT_BOOST : 1;
    const arr = rows[i]?.[field];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      const key = String(item || "").trim();
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + weight);
    }
  }
  return counts;
}

function topN(counts, n) {
  return Array.from(counts.entries())
    .sort(([, a], [, b]) => b - a)
    .slice(0, n)
    .map(([angle]) => angle);
}

function flattenInsights(ci) {
  if (Array.isArray(ci)) return ci.filter((x) => typeof x === "string");
  if (typeof ci === "object") {
    return Object.values(ci)
      .flatMap((v) => Array.isArray(v) ? v : [v])
      .filter((x) => typeof x === "string");
  }
  if (typeof ci === "string") return [ci];
  return [];
}
