"use client";

import { ChevronUpDownIcon, PlusIcon } from "@heroicons/react/24/outline";

function money(cents) {
  if (cents == null) return null;
  return `$${(cents / 100).toFixed(0)}`;
}

/**
 * The product this campaign is selling, on the right of the header. It's what
 * lets the analysis judge real profit: without a linked product (and its margin)
 * the report can only read return on ad spend. Click to link or change.
 *
 * ⚠️ NO FILL AND NO BORDER, UNLIKE THE DATE FILTER STACKED DIRECTLY BELOW IT.
 * They look like the same kind of control but they are not used like one: the
 * date range is a thing you actively change while reading, the product is a
 * thing you set once and then only glance at. Boxing both gave equal weight to
 * a live control and a piece of reference data, and put two filled rectangles
 * in the corner of a header whose whole problem was looking busy. The chevron
 * carries the "this opens something" signal; the fill only arrives on hover.
 *
 * ⚠️ THE NEGATIVE RIGHT MARGIN IS LOAD-BEARING. Without a border the button's
 * visible right edge is the chevron, not the box, so its padding would hang the
 * control a few pixels short of the date filter's border below it — exactly the
 * misalignment this was fixed for. -mr cancels the padding so the chevron lands
 * on the same vertical as that border, while the hover fill keeps its breathing
 * room.
 *
 * ⚠️ THERE IS NO DELETE BUTTON HERE ANYMORE, AND THAT IS WHAT FIXED THE
 * ALIGNMENT. It used to be a hover-revealed trash sitting in the flow at
 * opacity-0, which is invisible but still 24px wide — so the product control
 * hung 24px short of the date filter below it for no reason anyone could see.
 * Unlinking now lives in the modal this chip opens, next to the products you'd
 * pick instead, which is where a rare and destructive choice belongs.
 *
 * ⚠️ THE MARGIN IS ONLY PRINTED WHEN IT IS MISSING. The number itself lives on
 * hover and in the analysis that uses it, but "add margin" has to stay visible:
 * a linked product with no margin silently downgrades every profit verdict to
 * return on ad spend, and a prompt nobody can see is not a prompt.
 */
export default function HeaderProduct({ product, onLinkProduct }) {
  if (!product) {
    return (
      <button
        type="button"
        onClick={onLinkProduct}
        className="shrink-0 inline-flex items-center gap-1.5 text-[13px] text-slate hover:text-ink border border-dashed border-slate/30 hover:border-slate/50 rounded-lg px-3 py-1.5 transition-colors"
      >
        <PlusIcon className="w-3.5 h-3.5" />
        Link product
      </button>
    );
  }

  const img = product.images?.[0]?.thumb_url || product.images?.[0]?.url || null;
  const price = money(product.price_cents);
  const hasMargin = product.margin_percent != null;
  const full = `${product.title} · ${price || "No price"}${hasMargin ? ` · ${product.margin_percent}% margin` : ""}`;

  return (
    <button
      type="button"
      onClick={onLinkProduct}
      title={`${full} — click to change`}
      className="group/prod shrink-0 -mr-1.5 inline-flex items-center gap-2 px-1.5 py-1 rounded-md text-sm text-ink hover:bg-slate/5 transition-colors"
    >
      <span className="w-5 h-5 rounded bg-slate/15 overflow-hidden shrink-0">
        {img && <img src={img} alt="" className="w-full h-full object-cover" />}
      </span>
      <span className="truncate max-w-[150px]">
        {product.title}
        {price && <span className="text-slate"> · {price}</span>}
        {!hasMargin && <span className="text-apricot-deep"> · add margin</span>}
      </span>
      <ChevronUpDownIcon className="w-4 h-4 shrink-0 text-slate/60 group-hover/prod:text-slate transition-colors" />
    </button>
  );
}
