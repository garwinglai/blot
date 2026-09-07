/**
 * The look of one editable cell in a product row. Shared by ProductRow and
 * ProductNumberField so the name, the URL and the four economics fields all
 * reveal the same way on hover and hold the same box when they don't.
 */

// Borderless cell — reveals as editable on hover/focus. Same look across cells.
// ⚠️ THE RESTING STATE CARRIES THE BORDER TOO (transparent). Without it the box
// is 2px shorter until you click it, and the row jumps as you enter and leave a
// field. Every cell that swaps between a resting span and an input uses this on
// BOTH halves for that reason.
export const CELL =
  "w-full px-1.5 py-1 rounded border border-transparent bg-transparent hover:border-slate/15 hover:bg-paper focus:border-plum focus:bg-paper focus:ring-1 focus:ring-plum/15 outline-none transition-colors";

// Numeric cells use a flex wrapper so $/% sit adjacent to the value. The
// flex-direction/justify/align differ between the narrow card (stacked label +
// left value) and the wide table row (right value), so those live in the
// .product-row-grid @container rules in globals.css, not here.
export const CELL_WRAPPER =
  "flex gap-1 py-1 px-1.5 rounded border border-transparent bg-transparent hover:border-slate/15 hover:bg-paper focus-within:border-plum focus-within:bg-paper focus-within:ring-1 focus-within:ring-plum/15 transition-colors";

export const NUM_INPUT =
  "bg-transparent text-[12px] text-ink outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

// Inline field label — only shown in the narrow stacked card, where it sits as a
// tiny uppercase caption above its value (flex-basis:100% in globals.css drops
// the value to the next line). Hidden on the wide row, which has a column header.
export const FIELD_LABEL =
  "product-field-label text-[10px] uppercase tracking-wide text-slate/45 leading-none select-none";
