"use client";

import { PlusIcon, TrashIcon } from "@heroicons/react/24/outline";

function money(cents) {
  if (cents == null) return null;
  return `$${(cents / 100).toFixed(0)}`;
}

/**
 * The product this campaign is selling, shown on the right of the header. It's
 * what lets the analysis judge real profit: without a linked product (and its
 * margin) the report can only read return on ad spend. Click to link or change.
 * With nothing linked, a quiet "Link product" CTA sits in the same spot.
 */
export default function HeaderProduct({ product, onLinkProduct, onRemoveProduct }) {
  if (!product) {
    return (
      <button
        type="button"
        onClick={onLinkProduct}
        className="shrink-0 inline-flex items-center gap-1.5 text-[12px] font-medium text-slate hover:text-ink border border-dashed border-slate/30 hover:border-slate/50 rounded-lg px-3 py-2 transition-colors"
      >
        <PlusIcon className="w-3.5 h-3.5" />
        Link product
      </button>
    );
  }

  const img = product.images?.[0]?.thumb_url || product.images?.[0]?.url || null;
  const price = money(product.price_cents);
  const hasMargin = product.margin_percent != null;

  return (
    <div className="shrink-0 inline-flex items-center">
      <button
        type="button"
        onClick={onLinkProduct}
        title="Change linked product"
        className="inline-flex items-center gap-2.5 text-left hover:bg-slate/5 rounded-lg px-2 py-1.5 transition-colors"
      >
        <div className="w-9 h-9 rounded-md bg-slate/10 overflow-hidden shrink-0">
          {img && <img src={img} alt="" className="w-full h-full object-cover" />}
        </div>
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-ink truncate max-w-[160px]">{product.title}</p>
          <p className="text-[11px] text-slate/60">
            {price || "No price"}
            {hasMargin ? ` · ${product.margin_percent}% margin` : " · add margin"}
          </p>
        </div>
      </button>
      {onRemoveProduct && (
        <button
          type="button"
          onClick={onRemoveProduct}
          title="Remove product"
          aria-label="Remove product"
          className="shrink-0 p-1.5 rounded-lg text-slate/50 hover:text-red-500 hover:bg-red-500/[0.08] transition-colors"
        >
          <TrashIcon className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
