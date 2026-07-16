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

  // Structural strategy posture (Andromeda era) — the guidance the strategist
  // grounds its structure / audience / budget-control call on. Housed HERE
  // (dated, cited, refreshable) rather than hardcoded in the decision prompt, so
  // a refresh updates every decision at once and it can't silently go stale.
  structure: {
    stance: "broad-creative-diversity",
    principles: [
      "Creative diversity is the primary performance lever today, NOT audience micro-segmentation. Test variety in the CREATIVE; keep targeting broad and let Meta's algorithm find buyers.",
      "Default to broad / Advantage+ targeting. Reach for lookalike or interest targeting only when there is a strong seed (a real customer list) or a niche broad can't find efficiently — and say why.",
      "Cold start (new account, little or no conversion signal): one broad prospecting ad set. Splitting budget across many ad sets starves each of the conversions Meta needs to exit the learning phase.",
      "Low value-per-conversion or a small budget: keep the structure simple (a single ad set). You cannot afford fragmented learning.",
      "Add a retention / retargeting ad set ONLY when a usable audience exists (customer list, site-visitor pool). With none, go prospecting-only.",
      "Budget control: default to CBO (Meta shifts spend to the ad set that's working). Choose ABO (fixed budget per ad set) ONLY when you run more than one ad set AND a split must HOLD — e.g. a retention ad set Meta would otherwise starve by pouring everything into prospecting. With a single ad set they're identical, so leave it CBO.",
      "Cost-per-sale posture: how hard to push the target CPA against break-even. Default balanced. Go scale_volume (pay closer to break-even to win more auctions) when margin is healthy AND the goal is growth. Go protect_margin (reserve more cushion) when margin is thin or the product can't absorb a soft first week. This sets ambition, not a bid cap.",
    ],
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

/**
 * The strategist's structural guidance, rendered for the decision prompt. Emits
 * the cited Andromeda posture WITH a dated freshness stamp, so the model grounds
 * on the versioned module (not its training prior) and knows when the guidance
 * is due for a refresh. Framed as posture the strategist applies with judgment.
 */
export function renderStrategyGuidance(now = new Date()) {
  const stale = isGuidanceStale(now);
  const header = stale
    ? `Current Meta structural guidance (Advantage+/Andromeda). ⚠ Last reviewed ${META_GUIDANCE.lastReviewed}, now PAST its ${META_GUIDANCE.nextReviewDue} review date — treat as possibly stale and weigh the most current Meta delivery behavior you know:`
    : `Current Meta structural guidance (Advantage+/Andromeda), reviewed ${META_GUIDANCE.lastReviewed}:`;
  return [header, ...META_GUIDANCE.structure.principles.map((p) => `- ${p}`)].join("\n");
}

/**
 * The guidance version stamped onto a decision's audit — so a plan made on stale
 * guidance is visible, and we can tell which guidance drove which call.
 */
export function guidanceVersion(now = new Date()) {
  return {
    last_reviewed: META_GUIDANCE.lastReviewed,
    next_review_due: META_GUIDANCE.nextReviewDue,
    stale: isGuidanceStale(now),
  };
}
