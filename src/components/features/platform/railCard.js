// The left rail's cards are cut into the viewport's left edge rather than
// floating in from it: no left border, no left radius, so each one reads as a
// menu peeking out of the edge. The 16px of gutter the old inset needed goes
// back to the workspace.
//
// Shared by the New/History card, the panel nav, and the bottom-left dock so
// the three read as one rail instead of three near-identical copies of the
// same border string.
export const RAIL_CARD =
  "bg-paper border-y border-r border-slate/20 rounded-r-xl shadow-sm";

// Content width of the rail, matching the column reserved in the platform
// layout. The dock is `fixed`, so it can't inherit that width and states it.
export const RAIL_WIDTH_PX = 60;
