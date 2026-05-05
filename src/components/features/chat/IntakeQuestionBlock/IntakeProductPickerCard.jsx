"use client";

import { useState, useMemo, useEffect, useRef, forwardRef } from "react";
import { ShoppingBagIcon, ExclamationTriangleIcon, PlusIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import useSWR from "swr";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import IntakeFooter from "./IntakeFooter";

/**
 * Shopify product picker — select 1 product per campaign.
 * Auto-selects from @-mentioned product in chat history.
 */
export default function IntakeProductPickerCard({
  onSelect,
  onChatAbout,
  disabled,
  onPrev,
  mentionedProductId,
  mentionedMultiple = false,
  selectedProductId,
}) {
  const { data: products } = useSWR("shopify-products", fetchShopifyProducts, { refreshInterval: 3000 });
  const { openPanel } = useWorkspace();
  const [selectedId, setSelectedId] = useState(selectedProductId || mentionedProductId || null);
  const [search, setSearch] = useState("");
  const listRef = useRef(null);
  const selectedRowRef = useRef(null);
  const didScrollToSelectedRef = useRef(false);

  // Sync selection when returning to this step with an existing answer
  useEffect(() => {
    if (selectedProductId) setSelectedId(selectedProductId);
  }, [selectedProductId]);

  const productList = useMemo(() => {
    if (!products?.length) return [];
    return products
      .map((p) => ({
        id: p.shopify_product_id || p.id,
        dbId: p.dbId || p.id,
        name: p.title || p.product_name || "Product",
        priceCents: p.price_cents || null,
        marginPercent: p.margin_percent || null,
        imageUrl: p.images?.[0]?.url || null,
        productUrl: p.product_url || null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [products]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return productList;
    return productList.filter((p) => p.name.toLowerCase().includes(q));
  }, [productList, search]);

  // Match by id or dbId since @mentions store dbId while the list uses shopify_product_id
  const selected = productList.find((p) => p.id === selectedId || p.dbId === selectedId);

  // On step land, scroll the pre-selected row into view inside the scroll
  // container so users immediately see what's chosen — without scrolling the
  // outer chat. Only fires once per mount, not on every selection change.
  useEffect(() => {
    if (didScrollToSelectedRef.current) return;
    if (!selected) return;
    const container = listRef.current;
    const row = selectedRowRef.current;
    if (!container || !row) return;
    const rowTop = row.offsetTop - container.offsetTop;
    const rowCenter = rowTop - container.clientHeight / 2 + row.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, rowCenter), behavior: "auto" });
    didScrollToSelectedRef.current = true;
  }, [selected]);

  const handleConfirm = () => {
    if (!selected) return;
    onSelect?.(selected);
  };

  if (!products) {
    return <div className="py-4 text-center text-[13px] text-slate/50">Loading products...</div>;
  }

  if (!productList.length) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <ShoppingBagIcon className="w-10 h-10 text-slate/30" />
        <p className="text-[13px] text-slate/60">No products found. Connect Shopify or add manually.</p>
        <button
          type="button"
          onClick={() => openPanel("products")}
          className="flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium text-plum hover:bg-plum/10 rounded-lg transition-colors"
        >
          <PlusIcon className="w-4 h-4" />
          Add products
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-medium text-ink">Choose one</p>
        <div className="relative">
          <MagnifyingGlassIcon className="w-3.5 h-3.5 text-slate/40 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search"
            className="pl-7 pr-2 py-1 text-[12px] text-ink placeholder:text-slate/40 bg-slate/5 border border-slate/15 rounded-md focus:outline-none focus:border-ink/30 focus:bg-paper transition-colors w-40"
          />
        </div>
      </div>

      {mentionedMultiple && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200/60">
          <ExclamationTriangleIcon className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <p className="text-[12px] text-amber-800">
            We recommend 1 product per campaign. Multiple products dilute targeting and make it harder for Meta to optimize. Pick the one you want to test first.
          </p>
        </div>
      )}

      <div ref={listRef} className="space-y-1.5 max-h-[280px] overflow-y-auto">
        {filteredList.length === 0 ? (
          <p className="py-3 text-center text-[12px] text-slate/50">No products match "{search}"</p>
        ) : (
          filteredList.map((product) => {
            const isSelected = product.id === selectedId || product.dbId === selectedId;
            return (
              <ProductRow
                key={product.id}
                ref={isSelected ? selectedRowRef : null}
                product={product}
                isSelected={isSelected}
                onSelect={() => setSelectedId(product.id)}
              />
            );
          })
        )}
      </div>

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={handleConfirm}
        continueLabel="Continue"
        continueDisabled={!selected}
        disabled={disabled}
      />
    </div>
  );
}

const ProductRow = forwardRef(function ProductRow({ product, isSelected, onSelect }, ref) {
  const { name, imageUrl } = product;

  return (
    <button
      ref={ref}
      type="button"
      onClick={onSelect}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border text-left transition-colors
        ${isSelected
          ? "border-ink bg-ink/5"
          : "border-slate/15 hover:border-slate/30 hover:bg-slate/3"
        }`}
    >
      {imageUrl ? (
        <img src={imageUrl} alt={name} className="w-10 h-10 rounded-md object-cover shrink-0 border border-slate/10" />
      ) : (
        <div className="w-10 h-10 rounded-md bg-slate/10 flex items-center justify-center shrink-0">
          <ShoppingBagIcon className="w-5 h-5 text-slate/30" />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-ink truncate">{name}</p>
      </div>
      {isSelected && (
        <div className="w-5 h-5 rounded-full bg-ink flex items-center justify-center shrink-0">
          <svg className="w-3 h-3 text-paper" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
        </div>
      )}
    </button>
  );
});

async function fetchShopifyProducts() {
  const res = await fetch("/api/shopify/products");
  if (!res.ok) return [];
  const data = await res.json();
  return data.products || [];
}
