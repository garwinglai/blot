"use client";

import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";

export default function ProductPickerView({
  search,
  setSearch,
  filteredProducts,
  highlightedIndex,
  handleSelect,
  searchRef,
  itemRefs,
  onClose,
}) {
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center">
      <div className="absolute inset-0 bg-coal/20 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full max-w-lg mx-4 overflow-hidden">
        <div className="px-6 pt-6 pb-4">
          <h3 className="text-lg font-medium text-ink text-center">Select a Product</h3>
        </div>
        <div className="mx-4 mb-4 bg-silver/20 rounded-xl border border-silver/30 overflow-hidden">
          <div className="border-b border-silver/30 p-3">
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate" />
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products..."
                className="w-full pl-8 pr-3 py-1.5 bg-paper border border-silver/50 rounded-lg text-xs text-ink placeholder:text-slate outline-none focus:border-slate transition-colors"
              />
            </div>
          </div>
          <div className="p-3 max-h-[280px] overflow-y-auto">
            {filteredProducts.length === 0 ? (
              <p className="text-sm text-slate/60 text-center py-8">
                {search ? "No matches found" : "No products available"}
              </p>
            ) : (
              <div className="space-y-1">
                {filteredProducts.map((product, index) => {
                  const isHighlighted = index === highlightedIndex;
                  const imageCount = product.images?.length || 0;
                  return (
                    <button
                      key={product.id || product.dbId}
                      type="button"
                      ref={(el) => { itemRefs.current[index] = el; }}
                      onClick={() => handleSelect({
                        id: product.dbId || product.id,
                        label: product.title,
                        type: "product",
                        url: product.images?.[0]?.url,
                        images: product.images || [],
                      })}
                      className={`flex items-center gap-3 w-full px-3 py-2 rounded-lg transition-all ${
                        isHighlighted
                          ? "bg-plum/10 ring-1 ring-plum/30"
                          : "hover:bg-silver/30"
                      }`}
                    >
                      <div className="w-10 h-10 rounded-lg overflow-hidden bg-silver/50 flex-shrink-0 border border-silver/50">
                        {product.images?.[0]?.url ? (
                          <img
                            src={product.images[0].url}
                            alt={product.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate text-xs">?</div>
                        )}
                      </div>
                      <div className="flex-1 text-left min-w-0">
                        <p className={`text-sm font-medium truncate ${isHighlighted ? "text-plum" : "text-ink"}`}>
                          {product.title}
                        </p>
                        <p className="text-[10px] text-slate">
                          {imageCount} image{imageCount !== 1 ? "s" : ""}
                          {product.price_cents ? ` · $${(product.price_cents / 100).toFixed(2)}` : ""}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
