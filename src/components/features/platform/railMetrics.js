// The left side of the app is ONE column now. It used to be three — a New/History
// card, the panel nav, and a fixed bottom-left dock — each cut into the viewport's
// left edge with its own border string and its own width, which is why they never
// quite lined up. There is one rail, it runs the full height, and everything that
// used to float beside it is a row in it.
//
// Two widths, and the rail moves between them on hover: icons only at rest, icons
// plus their names when the pointer is in it.
//
// ⚠️ IT EXPANDS OVER THE WORKSPACE, IT DOES NOT PUSH IT. The layout reserves only
// the collapsed width, so crossing the rail with the pointer never reflows the
// panel or the chat underneath — a 164px shove of everything on screen is not a
// price worth paying for a label.
// ⚠️ 48 IS 15 + 18 + 15, NOT A ROUND NUMBER PICKED BY EYE. Every row is an 18px
// glyph inset by the group's px-1.5 plus its own px-[9px], so 15px of padding is
// already spoken for on the left. Anything but 48 leaves the whole icon column
// off-centre in the collapsed rail — at 52 it sat two pixels left of the middle.
export const RAIL_COLLAPSED_PX = 48;
export const RAIL_EXPANDED_PX = 216;

// Gap between the rail and the workspace's first column. The rail column owns the
// gutter on this side (WorkspaceShell deliberately carries no horizontal padding),
// so this is the one place the number lives.
//
// ⚠️ IT IS ZERO ON PURPOSE, AND THE CONSTANT STAYS SO THE REASON HAS SOMEWHERE TO
// LIVE. It was 0.75rem, which was right while the panel was a floating card — a
// card needs ground around it or it is just a rectangle. The panel is flush now
// (full height, no border, no radius; see WorkspaceShell), so it runs from the
// rail's edge to the chat splitter, and 12px of ground between the rail and a
// full-bleed panel would read as a seam nobody asked for rather than as a gutter.
// The rail's own `border-r` is the divider on this side now.
export const RAIL_GUTTER_REM = 0;
