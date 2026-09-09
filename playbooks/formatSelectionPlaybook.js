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
 *   "build" = plan-time cohort auto-generate (single image + user drop-in only).
 *   "analysis" / "editor" = user has real assets to assemble any format.
 * @param {number} facts.assetCount - distinct assets available for cards.
 * @returns {{image: boolean, video: boolean, carousel: boolean, reasons: object}}
 */
export function formatEligibility({ surface = "build", assetCount = 0 } = {}) {
  const reasons = {};

  // Image: always buildable — the product image is the base of every creative.
  const image = true;

  // Video: AI product-motion animates the generated ad image, so a clip from the
  // user is an upgrade, not a prerequisite. Buildable on every surface.
  const video = true;

  // ⚠️ THE KILL SWITCH OUTRANKS THE ASSET MATH. Carousel is off in production
  // (see CAROUSEL_ADS_ENABLED) because propose_ad_scenes has no carousel path and
  // the art director kept failing its schema on multi-card briefs, which stalled a
  // whole campaign. An "eligible" carousel is one Blot will offer, and offering a
  // format the drafting step cannot produce is the failure, not a missing asset.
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
  /**
   * ⚠️ ONE FORMAT MEANS NO MENU. With video and carousel both off, every ad is a
   * single image, so all ~400 tokens below describe a decision that has exactly one
   * outcome. Rendering it anyway does two kinds of damage: it spends prompt on a
   * choice that does not exist, and it makes Blot narrate a format recommendation
   * to the user, which reads as a question and invites an answer nothing can act on.
   *
   * The build still needs the format on the angle, so that one line stays.
   */
  if (!FORMAT_IS_A_CHOICE) {
    return "[CREATIVE FORMAT] Every ad is a single image right now. There is no format decision to make and nothing to ask the user about it — do not offer, recommend or discuss video or carousel as options for this campaign. Set each angle's recommended_format to \"image\" when you build.";
  }
  const lines = [
    "[CREATIVE FORMAT] You choose the ad format for each angle — single image, video, or carousel. Use your own judgment from the product, the angle, and what the user has; recommend a format and let the USER pick (they decide per ad). Don't default to a static out of habit.",
    "ASK FIRST for the user's OWN asset before you generate — their footage/photos beat generated ones. But ONLY offer a generate/animate fallback that's actually possible right now (per each format below). NEVER promise a format or asset path you can't fulfill.",
    // ⚠️ Points at [FORMAT HISTORY]. Without this the history block sat in the
    // prompt unread and every campaign defaulted to static: Blot could see its
    // options but not that it had already spent three ads on one of them. Still no
    // format-to-message mapping here — the history is a FACT to reason from, and
    // running the same format a fourth time is a legitimate choice if it is
    // winning. What it must not be is an accident.
    "READ [FORMAT HISTORY] BELOW BEFORE YOU CHOOSE. It says what this product has already been tested in, and in which angle. Testing a format you have already run several times is a real choice when it is working, but it must be a choice — say why. A format never tried is the cheapest new information you can buy.",
    "IF THE USER HASN'T SAID WHICH FORMAT THEY WANT, don't assume: recommend one, give the one-line reason from the product and the history, and let them pick. Mixing formats across a test (say a static and a video on the same angle, or different formats on different angles) is often the sharper spread — propose the mix, don't ration yourself to one.",
  ];
  if (!eligibility) {
    lines.push(`Formats: ${CREATIVE_FORMATS.map((f) => FORMAT_MENU[f].label).join(", ")}.`);
    return lines.join("\n");
  }
  // Single image — always buildable.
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
  // the format. If Blot agrees a format in chat but omits it here, the build
  // silently ships a single image (the exact bug this prevents).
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
