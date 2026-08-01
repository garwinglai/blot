/**
 * Format menu + buildability — the two FACTS the format decider needs, and
 * nothing more.
 *
 * DESIGN (deliberate, per owner 2026-07-31): this module does NOT tell Blot
 * which format is "good for" which message. That judgment belongs to the LLM,
 * reasoning from the actual product, angle, and what the user has — not to a
 * static rulebook that would pre-bias every decision (e.g. "video is for demos").
 * So there is intentionally NO winsWhen / avoidWhen / strategy→format mapping
 * here. If you're tempted to add "carousel is best for X", don't — surface the
 * option to the LLM and let it decide.
 *
 * What this module DOES own is the one thing the LLM must NOT get creative about:
 * what's actually BUILDABLE right now. Blot generates single images; it cannot
 * yet generate video or assemble a carousel from nothing. So video needs a real
 * clip and carousel needs ≥2 assets. `formatEligibility` is that fact gate — it
 * keeps Blot from recommending a format it can't produce (the silent-mismatch
 * trap), while leaving the actual choice to the model + the user (HITL).
 */

export const CREATIVE_FORMATS = ["image", "video", "carousel"];

/**
 * The menu — label + what each format REQUIRES to be built. No opinions on when
 * to use it; that's the LLM's call.
 */
export const FORMAT_MENU = {
  image: {
    label: "Single image",
    requires: "product image (always available — Blot generates it)",
  },
  video: {
    label: "Single video",
    requires: "a video clip (a user-shared clip today; AI product-motion is a later slice)",
  },
  carousel: {
    label: "Carousel",
    requires: "at least 2 assets/cards (existing assets today; build-time generation is a later slice)",
  },
};

/**
 * The honesty gate. Given the current surface + what assets exist, return which
 * formats can actually be AUTO-BUILT right now. A format that isn't buildable is
 * surfaced as a recommendation ("share a clip", "add images in the editor"),
 * never silently swapped for a weaker format.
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
  // motion (Slice 4) lifts this when it lands.
  const video = hasMotionSource || aiMotionEnabled;
  if (!video) reasons.video = "no video clip yet — recommend it and ask the user to share one";

  // Carousel: needs ≥2 assets/points. On analysis/editor the user has real
  // assets to assemble. At build time the generator makes single images, so
  // carousel is only auto-buildable once carousel generation lands.
  let carousel;
  if (surface === "build") {
    carousel = carouselGenEnabled && assetCount >= 2;
    if (!carousel) reasons.carousel = "can't auto-generate a carousel at build yet — recommend it and build it in the editor";
  } else {
    carousel = assetCount >= 2;
    if (!carousel) reasons.carousel = "need at least 2 assets for a carousel";
  }

  return { image, video, carousel, reasons };
}

/**
 * Guardrail: reconcile the LLM's chosen format with what's buildable. If the
 * chosen format isn't buildable here, build the best ELIGIBLE fallback and hand
 * back the original choice + a note so the caller can SURFACE it (never silently
 * hide the recommendation).
 *
 * @returns {{format: string, buildable: boolean, recommended: string, surface_note: string|null}}
 */
export function clampFormatToEligible(recommended, eligibility) {
  const want = CREATIVE_FORMATS.includes(recommended) ? recommended : "image";
  if (eligibility?.[want]) {
    return { format: want, buildable: true, recommended: want, surface_note: null };
  }
  const fallback = eligibility?.carousel ? "carousel" : "image";
  return {
    format: fallback,
    buildable: false,
    recommended: want,
    surface_note: eligibility?.reasons?.[want] || `${want} isn't buildable here yet`,
  };
}

/**
 * Prompt block: the format menu for THIS surface — what Blot can build now vs.
 * what to surface as a next step. Deliberately carries NO guidance on which
 * format fits which message — Blot decides that from the product + angle and
 * recommends to the user, who picks.
 */
export function renderFormatMenu(eligibility = null) {
  const lines = [
    "[CREATIVE FORMAT] You choose the ad format for each angle — single image, video, or carousel. Use your own judgment from the product, the angle, and what the user has; recommend a format and let the USER pick (they decide per ad). Don't default to a static out of habit.",
    "ASK FIRST, GENERATE SECOND. For whatever format you land on, ask the user for their OWN asset before you generate one — exactly as you do for a static image. For a VIDEO, ask if they have a short clip to run, or an image they'd like you to animate (their own footage beats a generated clip). For a CAROUSEL, ask if they have images for the cards. For a SINGLE IMAGE, ask if they have one to use. Generate only when they have nothing or tell you to go ahead. NEVER auto-generate a video or carousel without asking first.",
  ];
  if (!eligibility) {
    lines.push(`Formats: ${CREATIVE_FORMATS.map((f) => FORMAT_MENU[f].label).join(", ")}.`);
    return lines.join("\n");
  }
  const buildable = CREATIVE_FORMATS.filter((f) => eligibility[f]);
  const notYet = CREATIVE_FORMATS.filter((f) => !eligibility[f]);
  lines.push(`You can BUILD right now: ${buildable.map((f) => FORMAT_MENU[f].label).join(", ") || "Single image"}.`);
  if (notYet.length) {
    lines.push(
      `Needs an asset first — ${notYet
        .map((f) => `${FORMAT_MENU[f].label} (${eligibility.reasons?.[f] || FORMAT_MENU[f].requires})`)
        .join(", ")}. If one of those is your pick, RECOMMEND it plainly and say what to add — never silently ship a different format as if it were your choice.`,
    );
  }
  return lines.join("\n");
}

/**
 * Compact menu for embedding in a tool description — labels only, no opinions.
 * Pass the formats buildable on the calling surface.
 */
export function compactFormatMenu(formats = CREATIVE_FORMATS) {
  return formats
    .filter((f) => FORMAT_MENU[f])
    .map((f) => FORMAT_MENU[f].label)
    .join(", ");
}
