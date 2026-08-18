/**
 * The brand identity an ad must carry when nobody wrote one into its prompt.
 *
 * ⚠️ THE TEMPLATE FALLBACK WAS BRAND-BLIND, and it was invisible because it only
 * runs when an art-direction call fails. `buildAdInstruction` takes no brand
 * argument at all — no palette, no logo instruction, no advertiser's-own rule —
 * while the logo IMAGE is still attached downstream (BRAND_BEARING_INTENTS in
 * renderCreative). So the model was handed a logo with nothing said about it, and
 * did the obvious thing: it drew its own.
 *
 * Dogfooded 2026-08-17. One card of a four-card Blot carousel fell through to the
 * template and came back in navy and red instead of violet and coral, wearing a
 * fabricated BLOT wordmark rendered twice, captioned "The simple future of
 * e-commerce" — about a Meta ads tool. The other three cards on the same build
 * were on-brand, because their art director calls succeeded. That is what made it
 * read as a carousel consistency problem for two rounds of fixes: it is not.
 * ANY ad whose art director times out renders this way.
 *
 * Lives in its own file rather than beside FRAME_EXCLUSIONS in artDirectAd
 * because the fallback path exists precisely for when artDirectAd is unavailable
 * — including in tests, where mocking that module used to take this down with it.
 *
 * Pure — no IO.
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

  // ⚠️ NAMED, because an unexplained logo image is exactly what the model
  // improvises around. The art-directed path says this in its own words; the
  // template path said nothing, and a mark appeared out of nowhere.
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
