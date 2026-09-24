import { describe, it, expect } from "vitest";
import { shouldFollow, anchorWins } from "../useHomeScroll";

/**
 * The chat follows its own newest message down. Two decisions drive that, and both used to
 * read a symptom instead of a cause.
 *
 * ⚠️ THE BUG THIS PINS: following was switched off by DISTANCE ALONE. Every write the hook
 * makes goes down, to scrollHeight; only the reader can move the viewport up. A scroll event
 * is dispatched at the next rendering opportunity, not at the moment of the write, so when a
 * reply arrives in one piece — a tab click that mounts cards, an approval block, a plan —
 * the content has grown again before our own scroll is reported. The event then showed a
 * distance no human created, following turned itself off, and the rest of the reply streamed
 * in below the fold.
 */
describe("shouldFollow", () => {
  it("keeps following when a reply grows the list under us", () => {
    // Our own write, reported late: the view never moved up, the content moved down.
    expect(shouldFollow({ distance: 600, movedUp: false, following: true })).toBe(true);
  });

  it("stops following when the reader scrolls up", () => {
    expect(shouldFollow({ distance: 600, movedUp: true, following: true })).toBe(false);
  });

  it("stays off while the reader is still away", () => {
    expect(shouldFollow({ distance: 600, movedUp: false, following: false })).toBe(false);
  });

  it("re-arms once the reader is back at the bottom", () => {
    expect(shouldFollow({ distance: 0, movedUp: false, following: false })).toBe(true);
  });

  it("re-arms on the way back down, even mid-drag", () => {
    // Dragging the scrollbar down lands within the threshold before it lands exactly at 0.
    expect(shouldFollow({ distance: 40, movedUp: false, following: false })).toBe(true);
  });

  it("does not read shrinking content as the reader leaving", () => {
    // Content shrank (a card resolved, a message was hidden) and the browser clamped
    // scrollTop downward. That looks like moving up, but it lands at the bottom.
    expect(shouldFollow({ distance: 2, movedUp: true, following: true })).toBe(true);
  });
});

/**
 * ⚠️ THE SECOND BUG: a short conversation sits at scrollTop 0 while following the bottom
 * perfectly happily. That is also "near the top", so a scrollback anchor got armed there —
 * and the anchor branch ran BEFORE the follow check and returned, pinning the viewport a
 * fixed distance from the bottom. The next reply parked the view where it started.
 */
describe("anchorWins", () => {
  const now = 1_000_000;
  const fresh = { distanceFromBottom: 900, armedAt: now - 100 };

  it("restores scrollback for a reader who has left the bottom", () => {
    expect(anchorWins(fresh, false, now)).toBe(true);
  });

  it("loses to following, so a reply is never mistaken for a prepend", () => {
    expect(anchorWins(fresh, true, now)).toBe(false);
  });

  it("expires, so a page that never landed cannot hijack a later reply", () => {
    expect(anchorWins({ distanceFromBottom: 900, armedAt: now - 9000 }, false, now)).toBe(false);
  });

  it("is a no-op when nothing is armed", () => {
    expect(anchorWins(null, false, now)).toBe(false);
  });
});
