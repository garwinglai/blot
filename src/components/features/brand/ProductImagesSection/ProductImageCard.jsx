"use client";

import { useState } from "react";
import { mutate } from "swr";

const CATEGORY_LABELS = {
  product: "Product",
  hero: "Hero",
};

export default function ProductImageCard({ img }) {
  const [price, setPrice] = useState(
    img.price_cents != null ? (img.price_cents / 100).toFixed(2) : ""
  );

  const savePrice = async () => {
    const cents = price ? Math.round(parseFloat(price) * 100) : null;
    if (cents === img.price_cents) return;

    try {
      const res = await fetch(`/api/assets/${img.id}/price`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priceCents: cents }),
      });
      if (res.ok) mutate("assets");
    } catch (err) {
      console.error("[ProductImageCard] Price save failed:", err);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.target.blur();
    }
  };

  const isProduct = img.asset_category === "product";

  return (
    <div className="relative bg-silver/20 rounded-lg overflow-hidden group">
      <div className="aspect-square">
        <img
          src={img.url}
          alt={img.description || img.file_name}
          className="w-full h-full object-cover"
        />
        {img.asset_category && CATEGORY_LABELS[img.asset_category] && (
          <span className="absolute top-1 left-1 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider bg-black/60 text-white rounded">
            {CATEGORY_LABELS[img.asset_category]}
          </span>
        )}
        {img.description && (
          <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center p-2">
            <p className="text-[10px] text-white text-center line-clamp-3">
              {img.description}
            </p>
          </div>
        )}
      </div>
      {/* Price input — product images only */}
      {isProduct && (
        <div className="flex items-center gap-1 px-1.5 py-1">
          <span className="text-xs text-slate">$</span>
          <input
            type="number"
            step="0.01"
            min="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            onBlur={savePrice}
            onKeyDown={handleKeyDown}
            placeholder="Price"
            className="w-16 text-xs bg-transparent border-b border-silver/40 focus:border-plum outline-none py-0.5 text-ink placeholder:text-slate/40"
          />
        </div>
      )}
    </div>
  );
}
