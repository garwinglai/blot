import { describe, it, expect } from "vitest";
import { STICKY_SWITCH_COL, STICKY_NAME_COL } from "../tableSticky";

const px = (s, pattern) => {
  const hit = s.match(pattern)?.[1];
  return hit == null ? null : Number(hit);
};

describe("pinned table columns", () => {
  /**
   * ⚠️ THE TWO PINNED COLUMNS MUST OVERLAP, NEVER MEET EXACTLY. Making the
   * offset equal the width is right on paper and wrong on screen: browsers
   * resolve table columns to fractional widths, so a column occupying 83.5px
   * beside a neighbour pinned at 84px leaves half a pixel of the scrolling
   * columns showing through, and the ad names underneath flicker up the seam as
   * the table moves. The name column is pinned one pixel early and the switch
   * column's higher z-index hides the overlap.
   */
  it("pins the name column inside the switch column, not flush against it", () => {
    const width = px(STICKY_SWITCH_COL, /\bw-\[(\d+)px\]/);
    const offset = px(STICKY_NAME_COL, /left-\[(\d+)px\]/);

    expect(width).toBeTruthy();
    expect(offset).toBeLessThan(width);
    // One pixel of overlap closes the seam; much more starts clipping the
    // creative thumbnail behind the switch.
    expect(width - offset).toBeLessThanOrEqual(2);
  });

  // Auto table layout must not be able to squeeze the column narrower than the
  // offset the name column is pinned at.
  it("stops the switch column shrinking under its own offset", () => {
    const width = px(STICKY_SWITCH_COL, /\bw-\[(\d+)px\]/);
    const minWidth = px(STICKY_SWITCH_COL, /min-w-\[(\d+)px\]/);
    expect(minWidth).toBe(width);
  });

  /**
   * ⚠️ THE SECOND GUARD, AND THE ONE THAT DOESN'T DEPEND ON ARITHMETIC AT ALL.
   * The name column paints its own fill well to the left of where it starts, so
   * whatever the sub-pixel maths does, what sits behind the seam is card
   * colour rather than a scrolling ad name.
   */
  it("extends the name column's fill left across the seam", () => {
    expect(STICKY_NAME_COL).toMatch(/shadow-\[-\d+px_0_0_0_var\(--color-card\)/);
  });

  /**
   * ⚠️ TAILWIND SCANS SOURCE TEXT. A class composed at runtime from a constant
   * generates no CSS, so the column would silently collapse to its content
   * width and take the offset's correctness with it. These have to be literals.
   */
  it("spells its widths out as literal class names", () => {
    expect(STICKY_SWITCH_COL).not.toMatch(/\$\{/);
    expect(STICKY_NAME_COL).not.toMatch(/\$\{/);
  });

  // Both pass under the scrolling cells, so both need a solid fill. The pinned
  // cue (the soft right-edge shadow) belongs only on the outer one, or the pair
  // reads as two frozen blocks instead of one.
  it("gives both columns a solid fill and the pair a single edge", () => {
    expect(STICKY_SWITCH_COL).toContain("bg-card");
    expect(STICKY_NAME_COL).toContain("bg-card");
    expect(STICKY_SWITCH_COL).not.toContain("shadow-");
    expect(STICKY_NAME_COL).toMatch(/2px_0_6px_-4px/);
  });
});
