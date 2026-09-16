/**
 * The look of one editable cell in a product row. Shared by ProductRow and
 * ProductNumberField.
 *
 * One rule decides which of these a thing gets: a box means a value you type.
 * The four economics fields wear one at rest (CELL_WRAPPER) because a bare
 * number in a table reads as text and nobody clicks text. Everything else —
 * the name, the link, the description — reveals its box on hover (CELL), so the
 * row has somewhere for the eye to rest.
 */

// ⚠️ Every state carries a border of the same width, transparent included, or
// the row jumps 2px when a field is entered.
const REVEAL =
  "rounded-md border hover:bg-paper focus:bg-paper focus:ring-1 focus:ring-plum/15 outline-none transition-colors";

// Reveals on hover. The resting border is transparent, so the cell holds its box
// without drawing one.
export const CELL = `px-1.5 py-1 ${REVEAL} border-transparent hover:border-slate/25 focus:border-plum`;

// Numeric cells keep a hairline at rest — these are the fields the panel exists
// for. No fill: the border alone says "field", and four filled boxes per row
// turn the table into a wall. The flex wrapper sits $/% next to the value; its
// direction/justify differ between the narrow card and the wide table row, so
// those live in the .product-row-grid @container rules in globals.css.
export const CELL_WRAPPER =
  `flex gap-1 px-1.5 py-1 ${REVEAL} border-slate/20 hover:border-slate/35 focus-within:border-plum focus-within:bg-paper focus-within:ring-1 focus-within:ring-plum/15`;

// The link field's geometry, worn by BOTH the resting address and the input
// that replaces it. ⚠️ Keep it one constant: a span hugs its text where an
// input stretches, so spelling the two out separately is how the field ends up
// resizing the row the moment someone clicks into it.
export const LINK_FIELD = "flex-1 min-w-0";

export const NUM_INPUT =
  "bg-transparent text-[14px] text-ink outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

// Inline field label — only shown in the narrow stacked card, where it sits as a
// tiny uppercase caption above its value (flex-basis:100% in globals.css drops
// the value to the next line). Hidden on the wide row, which has a column header.
export const FIELD_LABEL =
  "product-field-label text-[11px] uppercase tracking-wide text-slate leading-none select-none";
