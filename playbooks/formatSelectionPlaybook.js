/**
 * Format menu + buildability, the two facts the format decider needs.
 *
 * This module does not say which format is "good for" which message. That
 * judgment belongs to the LLM, so there is no winsWhen / avoidWhen mapping here.
 *
 * It does own what is actually buildable right now. `formatEligibility` keeps
 * Blot from recommending a format it can't produce, while the choice stays with
 * the model and the user.
 */

import {
  CAROUSEL_ADS_ENABLED,
  FORMAT_IS_A_CHOICE,
} from "@/lib/ads/creative/videoAdsEnabled";

export const CREATIVE_FORMATS = ["image", "video", "carousel"];

/**
 * The menu — label + what each format REQUIRES to be built. No opinions on when
 * to use it; that's the LLM's call.
 */
export const FORMAT_MENU = {
  image: {
    label: "Single image",
    requires: "nothing — Blot generates it from the product photo",
  },
  video: {
    label: "Single video",
    requires: "nothing — the build animates the product into a clip; a user's own clip is an upgrade",
  },
  carousel: {
    label: "Carousel",
    requires: "nothing at build (cards are generated); ≥2 existing assets to assemble in the editor",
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
 *   "build" = plan-time auto-generate.
 *   "analysis" / "editor" = user has real assets to assemble any format.
 * @param {number} facts.assetCount - distinct assets available for cards.
 * @returns {{image: boolean, video: boolean, carousel: boolean, reasons: object}}
 */
export function formatEligibility({ surface = "build", assetCount = 0 } = {}) {
  const reasons = {};

  const image = true;

  // Video: AI product-motion animates the generated ad image, so a clip from the
  // user is an upgrade, not a prerequisite. Buildable on every surface.
  const video = true;

  // ⚠️ The kill switch outranks the asset math. propose_ad_scenes has no carousel
  // path, so an "eligible" carousel is one Blot offers and cannot draft.
  let carousel = false;
  if (!CAROUSEL_ADS_ENABLED) {
    reasons.carousel = "carousel ads are turned off right now";
  } else if (surface === "build") {
    // Build-time carousel is GENERATED from the product seed — it makes its own
    // cards, so it does NOT need pre-existing assets.
    carousel = true;
  } else {
    // Analysis / editor: the cards come from assets that already exist, so a
    // carousel needs at least 2 of them.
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
  // ⚠️ One format means no menu. Rendering it anyway makes Blot ask the user a
  // format question nothing can act on. The build still needs the format on the angle.
  if (!FORMAT_IS_A_CHOICE) {
    return "[CREATIVE FORMAT] Every ad is a single image right now. There is no format decision to make and nothing to ask the user about it — do not offer, recommend or discuss video or carousel as options for this campaign. Set each angle's recommended_format to \"image\" when you build.";
  }
  const lines = [
    "[CREATIVE FORMAT] You choose the ad format for each angle — single image, video, or carousel. Use your own judgment from the product, the angle, and what the user has; recommend a format and let the USER pick (they decide per ad). Don't default to a static out of habit.",
    "ASK FIRST for the user's OWN asset before you generate — their footage/photos beat generated ones. But ONLY offer a generate/animate fallback that's actually possible right now (per each format below). NEVER promise a format or asset path you can't fulfill.",
    // ⚠️ Points at [FORMAT HISTORY], which otherwise goes unread. The history is a
    // fact to reason from, not an order to rotate formats.
    "READ [FORMAT HISTORY] BELOW BEFORE YOU CHOOSE. It says what this product has already been tested in, and in which angle. Testing a format you have already run several times is a real choice when it is working, but it must be a choice — say why. A format never tried is the cheapest new information you can buy.",
    "IF THE USER HASN'T SAID WHICH FORMAT THEY WANT, don't assume: recommend one, give the one-line reason from the product and the history, and let them pick. Mixing formats across a test (say a static and a video on the same angle, or different formats on different angles) is often the sharper spread — propose the mix, don't ration yourself to one.",
  ];
  if (!eligibility) {
    lines.push(`Formats: ${CREATIVE_FORMATS.map((f) => FORMAT_MENU[f].label).join(", ")}.`);
    return lines.join("\n");
  }
  lines.push("- Single image: ask if they have an image to use; otherwise you generate from the product photo.");
  // Video — AI product-motion means the animate fallback always exists, so this
  // is unconditional. The ask-first rule still puts the user's own clip first.
  lines.push("- Video: ask if they have a short clip to run as the ad. If they don't, the CAMPAIGN BUILD animates the product into a clip for you — so when they okay it (\"animate it\", \"generate\"), set this angle's recommended_format to \"video\" and call build_campaign; it generates the clip straight into the plan, exactly like an image ad. Do NOT use generate_reel to make a separate preview in chat — that tool is for a STANDALONE reel saved to the library, not a campaign ad's creative.");
  // Carousel — when buildable, you GENERATE the cards (you do NOT assemble the
  // user's uploaded images into a carousel at build; that's the editor). When not
  // buildable, it's an editor task, not a build-time promise.
  if (eligibility.carousel) {
    lines.push("- Carousel: you can build it — you GENERATE the cards from the product (2-10). Per-card image swaps are an editor step; don't promise to assemble the user's own images into the carousel at build.");
  } else {
    lines.push(`- Carousel: you CANNOT auto-generate a carousel here yet (${eligibility.reasons?.carousel || "build it in the editor"}). Recommend it, ship the angle as a single image now, and have the user finish it as a carousel in the editor. Do NOT promise to assemble their images into a carousel at build.`);
  }
  // Load-bearing: the build only produces a video/carousel if the angle carries
  // the format. Otherwise it silently ships a single image.
  lines.push("CARRY THE FORMAT INTO THE BUILD: whatever format you agree on for an angle, you MUST set it as `recommended_format` on that angle when you call the build tool. If you leave it off, the build ships a plain single image no matter what you told the user.");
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
