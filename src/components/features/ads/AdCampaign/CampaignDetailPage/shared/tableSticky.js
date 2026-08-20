// Freezes the left of a table while the metrics scroll horizontally.
//
// TWO columns stay pinned, not one: the on/off switch and, next to it, the thing
// it acts on. Pinning only the name would slide the switch out of view exactly
// when someone scrolls out to the numbers that made them want to turn it off,
// and pinning only the switch would leave a row of toggles with nothing naming
// which ad set each one belongs to.
//
// ⚠️ THE SEAM BETWEEN THEM LEAKED, AND EXACT ARITHMETIC WAS NEVER GOING TO FIX
// IT. The pair was a declared width and a matching offset, which is correct on
// paper and wrong on screen: browsers resolve table column widths to fractions,
// so a column occupying 95.5px under a neighbour pinned at 96px leaves half a
// pixel of the scrolling columns showing through, and the ad names underneath
// flickered up the gap as the table moved. Chasing that with a rounder number
// just moves which zoom level it shows up at.
//
// So the seam is closed structurally instead, by two things that don't depend on
// the widths agreeing:
//
//   1. The name column is pinned ONE PIXEL LEFT of where the switch column ends,
//      so the two always overlap rather than ever meeting exactly. The switch
//      column sits at a higher z-index, so the overlap is invisible.
//   2. The name column paints its own fill 24px further left still, via a solid
//      left box-shadow. Whatever the sub-pixel maths does, the strip behind the
//      seam is card-coloured, not scrolling content.
//
// Both need a solid background (the scrolling cells pass underneath). The
// right-edge shadow is the "pinned" cue and belongs only on the outer of the
// two, so the pair reads as one frozen block rather than two. bg-card is
// near-seamless over the table's bg-card/50 surface, and is opaque in both
// themes — the leftward fill relies on that.
//
// ⚠️ THE WIDTH TRACKS THE SWITCH. OnOffSwitch decides how wide this cell's
// contents are, so resizing the toggle means resizing this: 96px fits the
// full-size switch (36px), its gap, an "Off" at text-sm and the cell's px-3
// padding, with a little room so a font swap can't push the column past its own
// offset and slide the pinned name column underneath it.
//
// ⚠️ WRITTEN OUT AS LITERALS ON PURPOSE. Tailwind scans source text for class
// names, so a width composed from a constant (`w-[${W}]`) generates no CSS at
// all and the column silently collapses.
export const STICKY_SWITCH_COL = "sticky left-0 z-20 bg-card w-[96px] min-w-[96px]";

export const STICKY_NAME_COL =
  "sticky left-[95px] z-10 bg-card shadow-[-24px_0_0_0_var(--color-card),2px_0_6px_-4px_rgba(15,23,42,0.12)]";
