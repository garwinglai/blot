// Shared tokens for the 1200x630 social-share card (Open Graph + Twitter).
// Values are lifted from the brand ramp in src/app/globals.css.

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

// ⚠️ THE GROUND IS sand, NOT THE paper THE OLD CARD USED. X and LinkedIn both
// render the preview on white, and paper (#faf8f5) has no edge against that —
// the card dissolves into the timeline and only the wordmark reads as an
// object. sand is warm enough to draw its own boundary in a feed.
export const SAND = "#F1E6DA";
export const INK = "#26221D";
export const SLATE = "#685F54";

// Dark chat tokens. The preview is painted in the app's DEFAULT theme, so what
// someone sees in the share card is what they get when they sign up.
export const CHAT_GROUND = "#151419"; // --color-paper, dark
export const CHAT_INK = "#eceaf0"; // --color-ink, dark
export const APRICOT = "#F4A798"; // --color-apricot-deep, dark: the Analyzing label

// ⚠️ THE USER BUBBLE IS raised (#2b2934), NOT THE card (#1f1d26) THE REAL
// BUBBLE USES. Against paper, card is a 4% step — correct in the product, where
// the bubble has a whole column of context around it, and invisible here, where
// the card is often shown at 500px wide and that step is the only thing saying
// two people are talking. raised is the next token up the same ramp.
export const CHAT_BUBBLE = "#2b2934";

export const GRADIENT =
  "linear-gradient(90deg, #795da5 0%, #bba8cf 35%, #F4A798 70%, #6FA388 100%)";

/** The brand signature bar that closes every card.
 *
 * ⚠️ THE WIDTH IS THE CANVAS, NOT 100%. On a padded parent satori resolves a
 * percentage against the CONTENT box, so `width: "100%"` made the bar stop 64px
 * short of the right edge and read as a rendering bug. */
export function GradientBar() {
  return (
    <div
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        width: OG_SIZE.width,
        height: 10,
        background: GRADIENT,
      }}
    />
  );
}
