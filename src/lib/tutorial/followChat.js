/**
 * Keep the chat pinned to the bottom while the walkthrough is writing.
 *
 * ⚠️ THIS EXISTS BECAUSE `scrollIntoView` IS THE WRONG TOOL HERE, AND IT WAS
 * WHAT ALL THREE TYPING SURFACES USED. Two separate faults, both of which the
 * owner saw as "the answer slides in and then hides itself behind the task box":
 *
 *   1. `block: "end"` aligns the sentinel with the bottom edge of the SCROLL
 *      CONTAINER, and the composer (with the task dock above it) is a sticky
 *      element sitting over that edge. So the newest line was scrolled to the
 *      one place in the container it could not be read.
 *   2. `behavior: "smooth"` animates, and every intermediate frame fires a
 *      scroll event. The panel reads those to decide whether the reader has
 *      scrolled away — one mid-animation frame is far enough from the bottom to
 *      count as "they are reading something older", so follow mode switched off
 *      and never came back. Everything typed after that landed off screen.
 *
 * The panel already knows how to do this properly: it measures to the true
 * bottom, instantly, and re-arms its own follow mode. See useHomeScroll and the
 * listener in PersistentChatPanel. This is how a component several trees below
 * it asks, without threading a ref through the transcript, the section and the
 * outro. Same shape as `blot:tutorial-choice` and `blot:products-saved`.
 *
 * ⚠️ SAFE TO CALL ON EVERY LINE. The handler is one property assignment. It is
 * deliberately NOT debounced: a line boundary is already a coarse beat, and
 * delaying the scroll behind the paint is what produces a visible lurch.
 */
export function followChat() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("blot:tutorial-speaking"));
}
