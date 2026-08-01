/**
 * Format-selection playbook — WHICH creative format (single image / video /
 * carousel) to run for a given angle, objective, and set of assets.
 *
 * Consolidates the format guidance that was scattered as prose across
 * creativeDirectionPlaybook.js ("Match format to message") and
 * platformBestPracticesPlaybook.js ("Format recommendations by objective") into
 * one grounded, cited source the decider reads. Blot picks the format; this is
 * the rulebook it applies (facts → LLM → guardrail → HITL, per the LLM-decides
 * pattern), NOT a hardcoded chooser.
 *
 * The load-bearing rule: recommend the BEST format for the message, but only
 * AUTO-BUILD one that's actually buildable on the current surface. Blot's
 * generator makes single images (and runs a user's dropped-in clip/photo
 * as-is); it does NOT yet generate carousels or AI video. So at plan/build time
 * carousel + AI-video are RECOMMENDATIONS to surface, not silent auto-builds —
 * `formatEligibility` is the gate that keeps the decider honest.
 *
 * Sources:
 * - Meta Business Help: Ad formats + Advantage+ creative best practices.
 * - Meta Creative best practices (format-by-objective, placement specs).
 * - Motion / Marpipe (2025): format performance in DR eCommerce (static still
 *   wins in many categories — don't assume video always wins).
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-07-31",
  nextReviewDue: "2026-10-31",
  sources: [
    { name: "Meta Business Help — Ad formats", url: "https://www.facebook.com/business/ads/ad-formats", accessed: "2026-07-31" },
    { name: "Meta — Advantage+ creative", url: "https://www.facebook.com/business/help/advantage-plus-creative", accessed: "2026-07-31" },
    { name: "Motion — Creative format benchmarks", url: "https://motionapp.com/blog", accessed: "2026-07-31" },
    { name: "Marpipe — Format testing", url: "https://marpipe.com/blog", accessed: "2026-07-31" },
  ],
  valuesToVerify: ["FORMAT_RULES"],
};

export const CREATIVE_FORMATS = ["image", "video", "carousel"];

/**
 * When each format wins, when to avoid it, and what it REQUIRES to be built.
 * `requires` is the honesty gate the eligibility check enforces.
 */
export const FORMAT_RULES = {
  image: {
    label: "Single image",
    winsWhen: [
      "one clear claim, offer, or price — it reads instantly with no motion",
      "a clean product shot or lifestyle scene the buyer gets at a glance",
      "most-aware / offer-led angles (discount, guarantee, bundle)",
      "you need volume fast and cheap — statics are the cheapest to produce and refresh",
    ],
    avoidWhen: [
      "the value is inherently temporal — a demo or transformation only makes sense in motion",
    ],
    // eCommerce reality: static outperforms video in many categories. Never
    // assume video wins by default.
    note: "The default, and often the winner in DR eCommerce. Works in every placement.",
    requires: "product image (always available — Blot generates it)",
  },
  video: {
    label: "Single video",
    winsWhen: [
      "the message needs MOTION — a demo, how-it-works, before/after, or transformation",
      "UGC / testimonial energy (a person using or vouching for the product)",
      "unboxing, texture, scale, or 'it actually does X' proof that a still can't show",
      "Reels / Stories-first placement (native 9:16, motion expected)",
    ],
    avoidWhen: [
      "the message is a single clear claim or offer — a static converts faster and cheaper",
      "there is no motion source (no user clip, and AI motion isn't available yet)",
    ],
    note: "Higher production cost. Strong on Reels/Stories; don't assume it beats a static in feed.",
    requires: "a motion source — a user-shared clip today (AI product-motion is a later slice)",
  },
  carousel: {
    label: "Carousel",
    winsWhen: [
      "multiple items, features, or steps — one card per point (feature breakdown, how-to)",
      "before/after or a sequence/story that pays off card by card",
      "multiple products or variants the buyer should swipe through",
      "stacking several proof points (a review or benefit per card)",
    ],
    avoidWhen: [
      "a single simple claim — one strong image beats a padded 2-card carousel",
      "Stories / Reels-first placement — carousel doesn't swipe there (feed / IG feed only)",
      "you only have one asset and one thing to say",
    ],
    note: "Higher feed engagement for multi-point messages. Feed / IG feed only, 2–10 cards.",
    requires: "at least 2 assets or points (from existing assets today; build-time generation is a later slice)",
  },
};

/**
 * Format leanings by angle_strategy — a STARTING lean, not a rule. The angle's
 * message wins ties; this just nudges the obvious fit. Blot may override with a
 * grounded reason.
 */
export const STRATEGY_FORMAT_LEAN = {
  offer: "image",          // a clear offer reads instantly
  cost_value: "image",     // price / value comparison — static
  risk_reversal: "image",  // guarantee stated plainly
  social_proof: "carousel", // stack proof points, or a video testimonial
  authority: "carousel",   // credentials / expert points
  time_saving: "video",    // show the speed
  effort_saving: "video",  // show the ease / before-after
  novelty: "video",        // motion shows the wow
  desire: "video",         // aspiration reads in motion or lifestyle still
  pain: "video",           // show the pain moment
  identity: "image",       // lifestyle still the buyer sees themselves in
  status: "image",         // aspirational product still
};

/**
 * The honesty gate. Given the current surface + what assets exist, return which
 * formats can actually be AUTO-BUILT right now. A format that's the best fit but
 * not buildable is surfaced as a recommendation, never silently auto-built.
 *
 * @param {object} facts
 * @param {"build"|"analysis"|"editor"} facts.surface - where the decision runs.
 *   "build" = plan-time cohort auto-generate (single image + user drop-in only).
 *   "analysis" / "editor" = user has real assets to assemble any format.
 * @param {boolean} facts.hasMotionSource - a usable video clip exists (user-shared).
 * @param {number} facts.assetCount - distinct assets available for cards.
 * @param {boolean} [facts.aiMotionEnabled=false] - AI product-motion is live (Slice 4).
 * @param {boolean} [facts.carouselGenEnabled=false] - build-time carousel generation is live.
 * @returns {{image: boolean, video: boolean, carousel: boolean, reasons: object}}
 */
export function formatEligibility({
  surface = "build",
  hasMotionSource = false,
  assetCount = 0,
  aiMotionEnabled = false,
  carouselGenEnabled = false,
} = {}) {
  const reasons = {};

  // Image: always buildable — the product image is the base of every creative.
  const image = true;

  // Video: needs an actual moving source. A user clip works on any surface; AI
  // motion (Slice 4) would lift this when it lands.
  const video = hasMotionSource || aiMotionEnabled;
  if (!video) reasons.video = "no motion source (no user clip; AI motion not available yet)";

  // Carousel: needs ≥2 assets/points. On analysis/editor the user has real
  // assets to assemble. At build time the generator makes single images, so
  // carousel is only auto-buildable once carousel generation lands.
  let carousel;
  if (surface === "build") {
    carousel = carouselGenEnabled && assetCount >= 2;
    if (!carousel) reasons.carousel = "build-time carousel generation not available yet — recommend it, build in the editor";
  } else {
    carousel = assetCount >= 2;
    if (!carousel) reasons.carousel = "need at least 2 assets for a carousel";
  }

  return { image, video, carousel, reasons };
}

/**
 * Guardrail: reconcile the LLM's recommended format with what's buildable.
 * Never silently downgrade in a way that hides the recommendation — if the best
 * format isn't buildable here, build the best ELIGIBLE fallback and flag the
 * recommendation so the caller can surface it (HITL: "this angle is stronger as
 * a video — share a clip").
 *
 * @returns {{format: string, buildable: boolean, recommended: string, surface_note: string|null}}
 */
export function clampFormatToEligible(recommended, eligibility) {
  const want = CREATIVE_FORMATS.includes(recommended) ? recommended : "image";
  if (eligibility?.[want]) {
    return { format: want, buildable: true, recommended: want, surface_note: null };
  }
  // Not buildable here — fall back to the best eligible format (image is always
  // eligible) and hand back a note so the recommendation isn't lost.
  const fallback = eligibility?.carousel ? "carousel" : "image";
  return {
    format: fallback,
    buildable: false,
    recommended: want,
    surface_note: eligibility?.reasons?.[want] || `${want} isn't buildable here yet`,
  };
}

/**
 * One-line-per-format guidance for embedding in a tool description (compact —
 * `renderFormatPlaybook` is the fuller prompt block). Pass the formats that are
 * actually buildable on the calling surface so the model never picks one it
 * can't ship.
 */
export function compactFormatGuidance(formats = CREATIVE_FORMATS) {
  return formats
    .filter((f) => FORMAT_RULES[f])
    .map((f) => `${FORMAT_RULES[f].label}: ${FORMAT_RULES[f].winsWhen[0]} — avoid when ${FORMAT_RULES[f].avoidWhen[0]}`)
    .join(". ");
}

/**
 * Prose block for the LLM prompt. Lists the format rules and — crucially — which
 * formats are buildable on THIS surface, so Blot recommends the best fit but
 * knows what it can actually produce vs. what to surface as a next step.
 */
export function renderFormatPlaybook(eligibility = null) {
  const lines = [
    "[CREATIVE FORMAT] Pick the format that fits each angle's MESSAGE — don't default to a static out of habit, and don't assume video always wins (statics win in many eCommerce categories).",
  ];
  for (const key of CREATIVE_FORMATS) {
    const r = FORMAT_RULES[key];
    lines.push(`- ${r.label}: best for ${r.winsWhen.slice(0, 3).join("; ")}. Avoid when ${r.avoidWhen[0]}. ${r.note}`);
  }
  if (eligibility) {
    const buildable = CREATIVE_FORMATS.filter((f) => eligibility[f]);
    const notYet = CREATIVE_FORMATS.filter((f) => !eligibility[f]);
    lines.push(
      `You can BUILD right now: ${buildable.join(", ") || "image"}.` +
        (notYet.length
          ? ` Not auto-buildable here: ${notYet.map((f) => `${f} (${eligibility.reasons?.[f] || "unavailable"})`).join(", ")}. If one of those is genuinely the best fit, RECOMMEND it plainly and say how to get it (share a clip for video; build a carousel in the editor) — never silently ship a weaker format as if it were your pick.`
          : ""),
    );
  }
  return lines.join("\n");
}
