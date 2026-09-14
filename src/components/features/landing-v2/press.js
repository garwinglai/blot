/**
 * The press. One depth, one speed, everywhere the page asks you to start (the
 * nav bar, the hero card, each pricing card, the closing block), so a click is
 * acknowledged before the modal takes a beat to mount.
 *
 * ⚠️ A signal, not decoration: it runs only while the pointer is genuinely
 * down and reports an event that is actually happening, not a loop or an
 * ambient state.
 *
 * 0.97, not 0.95: at 0.95 a full-width button visibly shrinks away from its
 * container edges and reads as the layout shifting.
 *
 * ⚠️ The two durations are the feel. `active:duration-75` overrides the
 * element's base duration only while pressed, so the button goes down in 75ms
 * (already under the finger) and comes back up on the base 200ms (a settle,
 * not a snap). Any element using these needs its own `transition` utility for
 * the base duration to exist at all.
 */
export const PRESS = "active:scale-[0.97] active:duration-75";

/**
 * The same press, driven by an ancestor's `:active` rather than the element's
 * own — for the hero, where the whole chat card is the button and the pill
 * inside it is what a reader thinks they are pressing. Put `group` on the real
 * control and this on the thing that should move.
 */
export const PRESS_IN_GROUP =
  "group-active:scale-[0.97] group-active:duration-75";
