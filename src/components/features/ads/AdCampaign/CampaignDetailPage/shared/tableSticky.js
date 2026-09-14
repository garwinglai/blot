// Freezes the left of a table while the metrics scroll horizontally.
//
// Two columns stay pinned: the on/off switch and the name of the thing it acts
// on, so neither scrolls away from the other.
//
// ⚠️ Browsers resolve table column widths to fractions, so a declared width with
// a matching offset leaves a half-pixel seam where scrolling content shows
// through. Two things close it without depending on the widths agreeing:
//
//   1. The name column is pinned one pixel left of where the switch column ends,
//      so the two overlap. The switch column's higher z-index hides the overlap.
//   2. The name column paints its own fill 24px further left via a solid left
//      box-shadow, so the strip behind the seam is card-coloured.
//
// Both need an opaque background, since the scrolling cells pass underneath.
// bg-card is opaque in both themes. The right-edge shadow sits only on the outer
// column so the pair reads as one frozen block.
//
// ⚠️ The width tracks OnOffSwitch. 96px fits the full-size switch (36px), its
// gap, an "Off" at text-sm and the cell's px-3 padding. Resize the toggle,
// resize this.
//
// ⚠️ Literal class names, because Tailwind scans source text. A width composed
// from a constant (`w-[${W}]`) generates no CSS and the column collapses.
export const STICKY_SWITCH_COL = "sticky left-0 z-20 bg-card w-[96px] min-w-[96px]";

export const STICKY_NAME_COL =
  "sticky left-[95px] z-10 bg-card shadow-[-24px_0_0_0_var(--color-card),2px_0_6px_-4px_rgba(15,23,42,0.12)]";
