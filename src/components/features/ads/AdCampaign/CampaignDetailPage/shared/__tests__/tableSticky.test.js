import { describe, it, expect } from "vitest";
import { STICKY_SWITCH_COL, STICKY_NAME_COL } from "../tableSticky";

describe("pinned table columns", () => {
  /**
   * ⚠️ ONE NUMBER, THREE PLACES. The switch column's width, its min-width and
   * the name column's left offset all have to be the same value: too small and
   * the two pinned columns overlap, too large and a strip of scrolling content
   * shows through the gap between them. Nothing in CSS notices when they drift,
   * and the symptom (a sliver of a metrics column peeking out mid-scroll) is
   * easy to look straight past.
   */
  it("pins the second column exactly where the first one ends", () => {
    const width = STICKY_SWITCH_COL.match(/\bw-\[(\d+px)\]/)?.[1];
    const minWidth = STICKY_SWITCH_COL.match(/min-w-\[(\d+px)\]/)?.[1];
    const offset = STICKY_NAME_COL.match(/left-\[(\d+px)\]/)?.[1];

    expect(width).toBeTruthy();
    expect(minWidth).toBe(width);
    expect(offset).toBe(width);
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
  // cue (the shadow) belongs only on the outer one, or the pair reads as two
  // frozen blocks instead of one.
  it("gives both columns a solid fill and the pair a single edge", () => {
    expect(STICKY_SWITCH_COL).toContain("bg-card");
    expect(STICKY_NAME_COL).toContain("bg-card");
    expect(STICKY_SWITCH_COL).not.toContain("shadow-");
    expect(STICKY_NAME_COL).toContain("shadow-");
  });
});
