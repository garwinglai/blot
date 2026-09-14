/**
 * The brand identity an ad must carry when nobody wrote one into its prompt.
 *
 * ⚠️ The template fallback runs only when an art-direction call fails.
 * `buildAdInstruction` takes no brand argument, while the logo image is still
 * attached downstream (BRAND_BEARING_INTENTS in renderCreative). Without this tail
 * the model gets a logo with nothing said about it, and draws its own mark in
 * off-brand colours.
 *
 * Lives in its own file, not in artDirectAd, because the fallback path must work
 * when artDirectAd is unavailable, including when a test mocks that module.
 *
 * Pure, no IO.
 */

import { hexes } from "@/lib/ai/agents/blot/creativePhase/generation/buildArtDirectorPrompt";

/** Stated on every ad, art-directed or not: a competitor's mark is never ours. */
export const FRAME_EXCLUSIONS =
  "Every brand name and logo in the frame is this advertiser's own.";

/**
 * @param {Object} args
 * @param {Object|null} [args.brand] — the brand kit ({ colors })
 * @param {boolean} [args.hasLogo] — a logo image is being attached to this render
 * @returns {string}
 */
export function brandIdentityTail({ brand = null, hasLogo = false } = {}) {
  const parts = [];

  const palette = hexes(brand?.colors);
  if (palette.length) {
    parts.push(
      "Every coloured field, panel, block and piece of type in the frame takes its colour from "
      + `this advertiser's own palette — ${palette.join(", ")} — and no other.`,
    );
  }

  // ⚠️ Name the logo image, or the model improvises a mark around it.
  if (hasLogo) {
    parts.push(
      "The LAST image provided is this advertiser's own logo. Reproduce it exactly as given — "
      + "same shape, lettering and proportions — small and quiet in one corner, and draw no "
      + "other mark anywhere in the frame.",
    );
  }

  parts.push(FRAME_EXCLUSIONS);
  return parts.join(" ");
}
