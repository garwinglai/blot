"use client";

import { CheckIcon } from "@heroicons/react/24/solid";

export default function ProductCard({ product, selected, onToggle, disabled }) {
  const price = product.price_cents != null
    ? `$${(product.price_cents / 100).toFixed(2)}`
    : null;

  return (
    <button
      type="button"
      onClick={() => onToggle(product.shopify_product_id)}
      disabled={disabled}
      className={`relative rounded-lg border-2 overflow-hidden transition-all text-left ${
        disabled ? "opacity-40 cursor-not-allowed" : "hover:border-plum/50"
      } ${selected ? "border-plum ring-2 ring-plum/30" : "border-silver/40"}`}
    >
      <div className="aspect-square bg-silver/10">
        {product.image_url ? (
          <img src={product.image_url} alt={product.title} className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate/30 text-xs">No image</div>
        )}
      </div>
      <div className="p-2">
        <p className="text-xs font-medium text-ink truncate">{product.title}</p>
        {price && <p className="text-[11px] text-slate mt-0.5">{price}</p>}
      </div>
      {selected && (
        <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-plum flex items-center justify-center">
          <CheckIcon className="w-4 h-4 text-cream" />
        </span>
      )}
    </button>
  );
}
