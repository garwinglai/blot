// Freezes a table's first column while the rest scrolls horizontally, so the
// creative / ad-set name stays in view next to the metrics you're reading.
// Needs a solid background (the scrolling cells pass underneath) plus a soft
// right-edge shadow as the "pinned" cue. bg-card is near-seamless over the
// table's bg-card/50 surface; the shadow carries the separation.
export const STICKY_FIRST_COL =
  "sticky left-0 z-10 bg-card shadow-[2px_0_6px_-4px_rgba(15,23,42,0.12)]";
