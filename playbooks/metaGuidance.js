/**
 * Current Meta best-practice guidance — the CITED, DATED source Blot's strategic
 * defaults stand on. Meta's delivery guidance shifts often (the Andromeda-era ML
 * retrieval engine, Advantage+, the moving stance on manual A/B tests), so this
 * module is a maintained artifact, not a hardcoded rule: every value carries a
 * source + a review date, and staleness is detectable so a human knows when to
 * re-verify.
 *
 * A/B testing is the first consumer (assessABTestViability in ./abTest.js). The
 * shape is deliberately general so other defaults (bid, placements, structure)
 * can move their guidance in here over time — one place Blot cites when it makes
 * the call.
 *
 * ⚠ VALUES TO VERIFY (see valuesToVerify): re-read Meta's live Business Help +
 * Advantage+ / A/B test pages each review cycle and update value + lastReviewed.
 *
 * SOURCES:
 * - Meta Business Help — About A/B testing / split testing.
 * - Meta Business Help — Learning phase (~50 optimization events / ad set / week).
 * - Meta — Advantage+ Sales / Shopping + campaign consolidation guidance
 *   (Andromeda-era: fewer ad sets, pool signal, let the model allocate).
 * - Statistical power: a ~15% effect at p<0.05 needs on the order of ~100
 *   conversions per cell (ties to statisticalSignificancePlaybook's 15% / 0.05).
 */

export const META_GUIDANCE = {
  lastReviewed: "2026-07-15",
  nextReviewDue: "2026-10-15", // ~quarterly; Meta guidance moves fast
  sources: [
    { name: "Meta Business Help — A/B testing", url: "https://www.facebook.com/business/help/1738164643098669", accessed: "2026-07-15" },
    { name: "Meta Business Help — Learning phase", url: "https://www.facebook.com/business/help/112167992830700", accessed: "2026-07-15" },
    { name: "Meta — Advantage+ / consolidation", url: "https://www.facebook.com/business/help/advantage-plus-sales-campaigns", accessed: "2026-07-15" },
  ],
  // Values a human should re-confirm against Meta's live docs each cycle.
  valuesToVerify: ["abTest.minConversionsPerCell", "abTest.learningEventsPerWeekPerCell"],

  // Andromeda-era structural stance: consolidate + let the model allocate.
  consolidation: {
    stance: "consolidate",
    note:
      "Meta's current delivery favors consolidated campaigns and Advantage+ over many manual splits. Fewer ad sets pool signal and exit the learning phase faster, so splitting budget is a deliberate exception, not a default.",
  },

  // A formal A/B (split) test is a budget-gated instrument, not a default.
  abTest: {
    learningEventsPerWeekPerCell: 50, // Meta learning-phase exit, PER non-overlapping cell
    minConversionsPerCell: 100, // rule of thumb for a callable ~15% winner at p<0.05
    minTestDays: 7,
    stance:
      "A formal split test needs each non-overlapping cell to independently clear the learning phase AND gather enough conversions for significance. On thin budgets, consolidation beats splitting.",
  },
};

/**
 * True when the guidance is past its review-due date and should be re-verified.
 * Takes an explicit `now` (Date or ISO string) so it's pure + testable; defaults
 * to the current date in app usage.
 */
export function isGuidanceStale(now = new Date()) {
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  const dueMs = Date.parse(META_GUIDANCE.nextReviewDue);
  if (!Number.isFinite(nowMs) || !Number.isFinite(dueMs)) return false;
  return nowMs > dueMs;
}
