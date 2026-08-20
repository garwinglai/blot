// Freezes the left of a table while the metrics scroll horizontally.
//
// TWO columns stay pinned, not one: the on/off switch and, next to it, the thing
// it acts on. Pinning only the name would slide the switch out of view exactly
// when someone scrolls out to the numbers that made them want to turn it off,
// and pinning only the switch would leave a row of toggles with nothing naming
// which ad set each one belongs to.
//
// Both need a solid background (the scrolling cells pass underneath). The
// right-edge shadow is the "pinned" cue and belongs only on the outer of the
// two, so the pair reads as one frozen block rather than two. bg-card is
// near-seamless over the table's bg-card/50 surface.
//
// ⚠️ 100px IS ONE NUMBER IN TWO PLACES AND THEY MUST STAY EQUAL. The second
// column is positioned by the first column's width, so a change to one is a
// change to both: too small and the pinned pair overlaps, too large and a strip
// of scrolling content shows through between them. They are declared together
// here rather than at the two call sites where they could drift apart. The
// value fits the toggle (36px), its gap, an "Off" label and px-3 padding, and
// the matching min-w stops auto table layout squeezing it under the offset.
//
// ⚠️ WRITTEN OUT AS LITERALS ON PURPOSE. Tailwind scans source text for class
// names, so a width composed from a constant (`w-[${W}]`) generates no CSS at
// all and the column silently collapses.
export const STICKY_SWITCH_COL = "sticky left-0 z-20 bg-card w-[100px] min-w-[100px]";

export const STICKY_NAME_COL =
  "sticky left-[100px] z-10 bg-card shadow-[2px_0_6px_-4px_rgba(15,23,42,0.12)]";
