// The left side of the app is one full-height rail.
//
// Two widths, and the rail moves between them on hover: icons only at rest, icons
// plus their names when the pointer is in it.
//
// ⚠️ It expands over the workspace, it does not push it. The layout reserves only
// the collapsed width, so crossing the rail never reflows the panel or the chat.
// ⚠️ 48 is 15 + 18 + 15. Every row is an 18px glyph inset by the group's px-1.5
// plus its own px-[9px], so any other width puts the icon column off-centre.
export const RAIL_COLLAPSED_PX = 48;
export const RAIL_EXPANDED_PX = 216;

// Gap between the rail and the workspace's first column. The rail column owns the
// gutter on this side (WorkspaceShell deliberately carries no horizontal padding),
// so this is the one place the number lives.
//
// Zero on purpose. The panel is flush (full height, no radius; see
// WorkspaceShell) from the rail's edge to the chat splitter, and the rail's own
// `border-r` is the divider on this side.
export const RAIL_GUTTER_REM = 0;
