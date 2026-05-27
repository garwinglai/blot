/**
 * computeBandConfidence — deterministic confidence label for a Tier 2
 * (LLM research) band, derived from the cited sources the LLM returned.
 *
 * LLMs are unreliable at self-assessing confidence — they default to
 * "moderate" or hallucinate. Confidence must be computed from evidence,
 * not asked of the model.
 *
 * Rules:
 *   HIGH      ≥2 sources from last 18 months AND from a recognized publisher
 *               AND band spread (high - low) < 50% of point estimate
 *   MODERATE  1 recognized source from last 18 months,
 *               OR 2+ sources but older (18-36 months),
 *               OR 2+ sources but band spread 50-100% of point
 *   LOW       only sources >36 months old,
 *               OR <2 sources of any kind,
 *               OR no recognized publisher,
 *               OR band spread >100% of point
 *   NONE      0 cited sources → caller should treat as tier3_unavailable
 *
 * Recognized publisher list is the union of sources in the v1 static
 * benchmark playbook (funnelBenchmarkPlaybook.js) plus a small set of
 * domain-quality publishers. Extending this list is the right move when
 * the LLM consistently surfaces a new high-quality benchmark source.
 */

// Source: extracted from funnelBenchmarkPlaybook.js v2 sources list
// + DTC analytics ecosystem (2026-05-26) | confidence: HIGH
const RECOGNIZED_PUBLISHERS = Object.freeze([
  "triplewhale", "mhigrowthengine", "sovran", "affectgroup",
  "adamigo", "wordstream", "klaviyo", "lebesgue", "dtcpages",
  "shopify", "vaizle", "billo", "admanage", "foundrycro",
  "benly", "getkoro", "hawky",
  // Quality DTC analytics platforms that publish benchmarks
  "northbeam", "rockerbox", "polar", "motion", "elevar",
  // Meta/business publishers
  "meta.com", "developers.facebook.com",
]);

const RECENT_MONTHS = 18;
const STALE_MONTHS = 36;

/**
 * @param {Object} args
 * @param {Array<{name?: string, url?: string, date?: string}>} args.sources
 *   The cited_sources array from the LLM's Tier 2 response.
 * @param {number|null} args.low — band low value
 * @param {number|null} args.high — band high value
 * @param {number|null} args.point — band point estimate
 * @returns {"high"|"moderate"|"low"|"none"}
 */
export function computeBandConfidence({ sources = [], low = null, high = null, point = null } = {}) {
  if (!Array.isArray(sources) || sources.length === 0) return "none";

  const now = Date.now();
  const sourceQuality = sources.map((s) => ({
    recognized: isRecognizedPublisher(s),
    monthsOld: monthsBetween(s.date, now),
  }));

  const recognized = sourceQuality.filter((s) => s.recognized);
  const recentRecognized = recognized.filter((s) => s.monthsOld != null && s.monthsOld <= RECENT_MONTHS);

  const anyRecent = sourceQuality.some((s) => s.monthsOld != null && s.monthsOld <= RECENT_MONTHS);
  const allStale = sourceQuality.every((s) => s.monthsOld == null || s.monthsOld > STALE_MONTHS);

  const spreadRatio = computeSpreadRatio(low, high, point);

  // LOW gates fire first — they trump higher labels.
  if (allStale) return "low";
  if (sources.length < 2) return "low";
  if (recognized.length === 0) return "low";
  if (spreadRatio != null && spreadRatio > 1.0) return "low";

  // HIGH requires: ≥2 recent recognized + tight spread.
  if (recentRecognized.length >= 2 && (spreadRatio == null || spreadRatio < 0.5)) {
    return "high";
  }

  // Everything else is MODERATE: ≥1 recent recognized, OR ≥2 sources,
  // OR spread between 50%-100% of point.
  if (recentRecognized.length >= 1) return "moderate";
  if (sources.length >= 2 && anyRecent) return "moderate";
  if (spreadRatio != null && spreadRatio <= 1.0) return "moderate";

  return "low";
}

function isRecognizedPublisher({ name = "", url = "" } = {}) {
  const haystack = `${name} ${url}`.toLowerCase();
  return RECOGNIZED_PUBLISHERS.some((needle) => haystack.includes(needle));
}

function monthsBetween(dateStr, nowMs) {
  if (!dateStr) return null;
  const t = Date.parse(dateStr);
  if (!Number.isFinite(t)) return null;
  return (nowMs - t) / (1000 * 60 * 60 * 24 * 30.44);
}

function computeSpreadRatio(low, high, point) {
  if (low == null || high == null || point == null || point <= 0) return null;
  const spread = Math.abs(high - low);
  return spread / point;
}
