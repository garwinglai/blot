"use client";

import Image from "next/image";

export default function ProductCard({ vm }) {
  const product = vm?.product;
  if (!product) return null;
  const dollars = product.priceCents != null ? Math.round(product.priceCents / 100) : null;

  return (
    <div className="flex items-center gap-3">
      <div className="relative w-14 h-14 rounded-lg overflow-hidden bg-slate/8 shrink-0 border border-slate/10">
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt={product.name || "Product"}
            fill
            className="object-cover"
            sizes="56px"
            unoptimized
          />
        ) : null}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-wide text-slate">Promoting</p>
        <p className="text-[14px] font-medium text-ink truncate">{product.name || "Product"}</p>
        {dollars != null && (
          <p className="text-[12px] text-slate">${dollars}</p>
        )}
      </div>
    </div>
  );
}
