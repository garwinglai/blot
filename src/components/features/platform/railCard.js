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

// Content width of the rail. The platform layout's left column and the fixed
// bottom-left dock both derive their width from this, so it's the one place the
// number lives. Sized to the longest label ("Campaigns") with breathing room on
// both sides — at 60px that word ran flush to the card's edges.
export const RAIL_WIDTH_PX = 68;

// The bottom-left dock is narrower than the nav above it. The nav's width is
// set by its longest label ("Campaigns"); the dock's rows carry no labels at
// all — three bare icons — so inheriting the nav's width padded them with empty
// space they had no use for. Sized to the icon plus its own breathing room.
export const DOCK_WIDTH_PX = 48;
