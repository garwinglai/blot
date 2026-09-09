/**
 * The press. One depth, one speed, everywhere the page asks you to start.
 *
 * The landing page makes a single ask in four places — the nav bar, the hero
 * card, each pricing card, and the closing block — and until now none of them
 * moved when clicked. On a page whose entire job is to get one button pressed,
 * the button not acknowledging the press is the gap: the modal takes a beat to
 * mount, and in that beat nothing had confirmed the click landed.
 *
 * ⚠️ THIS IS A SIGNAL, NOT DECORATION, which is what lets it past the motion
 * policy (see project_motion_policy). It runs only while the pointer is
 * genuinely down and it reports an event that is actually happening. It is not
 * a loop, an ambient state, or a hint.
 *
 * 0.97, not 0.95: at 0.95 a full-width button visibly shrinks away from its
 * container edges and reads as the layout shifting. 3% is felt more than seen,
 * which is what a press should be.
 *
 * ⚠️ THE TWO DURATIONS ARE THE FEEL. `active:duration-75` overrides the
 * element's base duration only while pressed, so the button goes down in 75ms
 * (already under the finger) and comes back up on the base 200ms (a settle, not
 * a snap). Both halves at one speed feels either mushy going down or twitchy
 * coming up. Any element using these needs its own `transition` utility for the
 * base duration to exist at all.
 */
export const PRESS = "active:scale-[0.97] active:duration-75";

/**
 * The same press, driven by an ANCESTOR's `:active` rather than the element's
 * own — for the hero, where the whole chat card is the button and the pill
 * inside it is what a reader thinks they are pressing. Put `group` on the real
 * control and this on the thing that should move.
 */
export const PRESS_IN_GROUP =
  "group-active:scale-[0.97] group-active:duration-75";
