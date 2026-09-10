"use client";

import Image from "next/image";
import { Button } from "@/components/ui";

export default function ProductGrid({ products, selectedIds, onToggle, onSelectAll }) {
  const selectableIds = products.filter((p) => !p.already_imported).map((p) => p.id);
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selectedIds.includes(id));

  return (
    <div className="text-left">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-ink">Product Images</h3>
        <div className="flex items-center gap-2">
          {selectedIds.length > 0 && (
            <span className="text-xs text-plum font-medium">{selectedIds.length} selected</span>
          )}
          {selectableIds.length > 0 && (
            <Button
              variant="subtle"
              size="xs"
              onClick={() => onSelectAll(allSelected ? [] : selectableIds)}
              className="text-plum hover:bg-plum/10 hover:text-plum"
            >
              {allSelected ? "Deselect all" : "Select all"}
            </Button>
          )}
        </div>
      </div>
      {products.length >= 50 && (
        <p className="text-[11px] text-slate mb-2">Showing top 50 products by revenue</p>
      )}
      <div className="grid grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
        {products.map((product) => {
          const isSelected = selectedIds.includes(product.id);
          const isImported = product.already_imported;
          return (
            <button
              key={product.id}
              onClick={() => !isImported && onToggle(product.id)}
              disabled={isImported}
              className={`relative rounded-lg border-2 overflow-hidden transition-all aspect-square ${
                isImported
                  ? "border-slate/10 opacity-40 cursor-not-allowed"
                  : isSelected
                    ? "border-plum ring-1 ring-plum/30"
                    : "border-slate/20 hover:border-slate/40"
              }`}
            >
              {product.image_url ? (
                <Image src={product.image_url} alt={product.title} fill className="object-cover" sizes="120px" unoptimized />
              ) : (
                <div className="w-full h-full bg-silver/20 flex items-center justify-center">
                  <span className="text-xs text-slate/40">No image</span>
                </div>
              )}
              {isImported ? (
                <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 bg-slate/80 text-white text-[9px] rounded font-medium">
                  Imported
                </div>
              ) : (
                <div className={`absolute top-1.5 right-1.5 w-5 h-5 rounded border-2 flex items-center justify-center ${
                  isSelected ? "bg-plum border-plum" : "bg-raised/80 border-slate/40"
                }`}>
                  {isSelected && (
                    <svg className="w-3 h-3 text-on-plum" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                    </svg>
                  )}
                </div>
              )}
              <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-4">
                <span className="text-[10px] text-white truncate block">{product.title}</span>
                {product.price_cents != null && (
                  <span className="text-[9px] text-white/70">${(product.price_cents / 100).toFixed(2)}</span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
