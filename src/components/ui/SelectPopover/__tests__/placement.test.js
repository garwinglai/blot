import { describe, it, expect } from "vitest";
import { placement, centeredScrollTop } from "../placement";

/** A trigger rect, the shape getBoundingClientRect returns. */
const at = ({ top, left, width = 200, height = 20 }) => ({
  top,
  left,
  width,
  height,
  bottom: top + height,
  right: left + width,
});

const VIEW = { vw: 1440, vh: 900 };

describe("placement", () => {
  it("opens under the trigger and as wide as it, for a form field", () => {
    const p = placement(at({ top: 200, left: 300, width: 360 }), VIEW);
    expect(p.top).toBe(224);
    expect(p.left).toBe(300);
    expect(p.width).toBe(360);
    expect(p.bottom).toBeUndefined();
  });

  /** The compact list hangs off the right edge of its trigger, not the left. */
  it("right-aligns the compact list to its trigger", () => {
    // A "Past research (3)" control ending 40px from a 500px-wide panel's edge.
    const p = placement(at({ top: 60, left: 340, width: 120 }), { ...VIEW, compact: true });
    expect(p.width).toBe(320);
    expect(p.left).toBe(460 - 320);
  });

  it("never opens off the left of the window, however far left the trigger is", () => {
    const p = placement(at({ top: 60, left: 4, width: 60 }), { ...VIEW, compact: true });
    expect(p.left).toBe(8);
  });

  it("never opens off the right of the window", () => {
    const p = placement(at({ top: 200, left: 1300, width: 300 }), VIEW);
    expect(p.left + p.width).toBeLessThanOrEqual(VIEW.vw - 8);
  });

  /** A portalled list is not clipped by the panel, so it must flip up on its own. */
  it("opens upwards when the space below cannot hold the list", () => {
    const p = placement(at({ top: 700, left: 300 }), VIEW);
    expect(p.top).toBeUndefined();
    expect(p.bottom).toBe(900 - 700 + 4);
  });

  it("stays downwards when below is tight but above is tighter", () => {
    // 120px from the top of a short window: below (330) beats above (104).
    const p = placement(at({ top: 120, left: 300 }), { vw: 1440, vh: 490 });
    expect(p.top).toBe(144);
  });

  it("caps the list to the room it has, so the footer is not pushed off", () => {
    // A short window: 234px above the trigger, 214px below, so it flips up and
    // takes the 234 rather than asking for the 336 it would like.
    const p = placement(at({ top: 250, left: 300 }), { vw: 1440, vh: 500 });
    expect(p.bottom).toBe(254);
    expect(p.maxHeight).toBe(234);
  });

  it("never asks for more height than the list wants", () => {
    const p = placement(at({ top: 100, left: 300 }), VIEW);
    expect(p.maxHeight).toBe(288 + 48);
  });

  /** A few rows beat no rows: a tiny window must still get a usable minimum height. */
  it("keeps a usable minimum when both sides are cramped", () => {
    const p = placement(at({ top: 90, left: 300 }), { vw: 1440, vh: 200 });
    expect(p.maxHeight).toBe(120);
  });
});

/**
 * A list of 48 times is the case this exists for: opened cold it shows the small
 * hours while the chosen 7:00 AM sits far below the fold, so the control looks like
 * it forgot its own value.
 */
describe("centeredScrollTop", () => {
  // 48 rows of 36px in a 336px window — the time picker, roughly.
  const LIST = { rowHeight: 36, listHeight: 336, listScrollHeight: 48 * 36 };

  it("centres the chosen row", () => {
    // Row 15 (7:00 AM) sits at 540px; centring it puts the list at 390.
    expect(centeredScrollTop({ ...LIST, rowTop: 540 })).toBe(390);
  });

  it("does not scroll past the top for an early choice", () => {
    // 12:30 AM is the second row. Centring wants a negative offset; blank space
    // above the list with the selection off screen is worse than not scrolling.
    expect(centeredScrollTop({ ...LIST, rowTop: 36 })).toBe(0);
    expect(centeredScrollTop({ ...LIST, rowTop: 0 })).toBe(0);
  });

  it("does not scroll past the end for a late choice", () => {
    // 11:30 PM is the last row. The furthest the list can go is scrollHeight - height.
    const last = centeredScrollTop({ ...LIST, rowTop: 47 * 36 });
    expect(last).toBe(48 * 36 - 336);
  });

  it("stays put when the whole list already fits", () => {
    // Three cadences in a window taller than they are: nothing to scroll.
    expect(centeredScrollTop({ rowTop: 72, rowHeight: 36, listHeight: 336, listScrollHeight: 108 }))
      .toBe(0);
  });
});
