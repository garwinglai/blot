"use client";

import { useState, useRef } from "react";
import { mutate } from "swr";
import ProductCard from "./ProductCard";

const MAX_SELECTED = 20;

const setsEqual = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

export default function SelectProductsStep({ shopifyHydrate, onContinue, onBack, initialSelectedIds }) {
  const [selected, setSelected] = useState(() => initialSelectedIds ? new Set(initialSelectedIds) : new Set());
  const [submitting, setSubmitting] = useState(false);
  const [saveProgress, setSaveProgress] = useState(null);
  const initialSelectedRef = useRef(initialSelectedIds ? new Set(initialSelectedIds) : new Set());

  // Loading covers idle (haven't started yet) and hydrating (in flight) so we
  // never flash an empty state before the fetch has had a chance to resolve.
  const status = shopifyHydrate?.status;
  const loading = status === "idle" || status === "hydrating" || status === "streaming";
  const hydrateProducts = shopifyHydrate?.result?.products?.products || [];
  const isEmpty = !loading && hydrateProducts.length === 0;

  // Map hydrate results into the shape ProductCard expects.
  const products = hydrateProducts.map((p) => ({
    ...p,
    shopify_product_id: p.id,
    image_url: p.image || null,
    price_cents: p.variants?.[0]?.price != null
      ? Math.round(parseFloat(p.variants[0].price) * 100)
      : null,
  }));

  const toggle = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_SELECTED) next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selected.size === Math.min(products.length, MAX_SELECTED)) {
      setSelected(new Set());
    } else {
      const ids = products.slice(0, MAX_SELECTED).map((p) => p.shopify_product_id);
      setSelected(new Set(ids));
    }
  };

  const handleContinue = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const productIds = [...selected];
      const changed = !setsEqual(selected, initialSelectedRef.current);

      if (changed) {
        const selectedProducts = products.filter((p) => selected.has(p.shopify_product_id));
        const payload = selectedProducts.map((p) => ({
          id: p.shopify_product_id,
          title: p.title,
          handle: p.handle,
          status: p.status,
          productType: p.productType,
          product_url: p.product_url,
          variants: p.variants,
        }));

        setSaveProgress(selectedProducts.length > 0 ? `Importing ${selectedProducts.length} products...` : "Saving...");
        const selectRes = await fetch("/api/onboarding/select-products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ products: payload }),
        });
        const selectData = await selectRes.json().catch(() => ({}));
        const idMap = selectData?.idMap || {};

        // Save selected product images as assets, link to freshly-inserted product rows.
        const deselectedIds = [...initialSelectedRef.current].filter((id) => !selected.has(id));
        const deselectedUrls = hydrateProducts
          .filter((p) => deselectedIds.includes(p.id) && p.image)
          .map((p) => p.image);
        const imagesToSave = selectedProducts.filter((p) => p.image_url);

        if (imagesToSave.length > 0 || deselectedUrls.length > 0) {
          const images = imagesToSave.map((p) => ({
            imageUrl: p.image_url,
            fileName: `Product_${(p.title || "Product").replace(/[^a-zA-Z0-9\s-]/g, "").replace(/\s+/g, "_").slice(0, 40)}`,
            category: "product",
            description: p.title,
            sourceUrl: p.image_url,
            priceCents: p.price_cents,
            productDbId: idMap[p.shopify_product_id] || null,
          }));

          await fetch("/api/assets/save-selected", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              images,
              ...(deselectedUrls.length > 0 && { removeSourceUrls: deselectedUrls }),
            }),
          });

          initialSelectedRef.current = new Set(selected);
          mutate("assets");
        } else {
          initialSelectedRef.current = new Set(selected);
        }

        mutate("shopify-data");
      }

      await onContinue(productIds);
    } catch {
      setSubmitting(false);
      setSaveProgress(null);
    }
  };

  const allSelected = selected.size === Math.min(products.length, MAX_SELECTED) && products.length > 0;

  return (
    <div>
      <button onClick={onBack} disabled={submitting} className="mb-4 text-sm text-slate/60 hover:text-slate transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
        &larr; Back
      </button>
      <div className="text-center mb-6">
        <h1 className="text-2xl font-semibold text-ink mb-2">Select your products</h1>
        <p className="text-slate text-sm">
          {loading
            ? "Fetching your Shopify products..."
            : isEmpty
              ? "No products found in your Shopify store."
              : `Select up to ${MAX_SELECTED} products to import. You can add more anytime in Assets.`}
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 text-sm text-slate py-12">
          <div className="w-4 h-4 border-2 border-plum border-t-transparent rounded-full animate-spin" />
          <span>Fetching products...</span>
        </div>
      ) : isEmpty ? (
        <div className="text-center py-8">
          <p className="text-sm text-slate/60 mb-6">You can add products later in Assets inside Blot.</p>
          <button
            onClick={() => onContinue([])}
            className="px-6 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors"
          >
            Continue
          </button>
        </div>
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs text-slate">{selected.size} of {MAX_SELECTED} selected</span>
            <div className="flex items-center gap-3">
              {selected.size >= MAX_SELECTED && (
                <span className="text-xs text-apricot">Maximum reached</span>
              )}
              <button onClick={handleSelectAll} className="text-xs text-plum hover:text-plum/80 font-medium transition-colors">
                {allSelected ? "Deselect all" : "Select all"}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[50vh] overflow-y-auto pb-4">
            {products.map((product) => (
              <ProductCard
                key={product.shopify_product_id}
                product={product}
                selected={selected.has(product.shopify_product_id)}
                onToggle={toggle}
                disabled={!selected.has(product.shopify_product_id) && selected.size >= MAX_SELECTED}
              />
            ))}
          </div>
          <button
            onClick={handleContinue}
            disabled={submitting}
            className="w-full mt-4 px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {saveProgress || (selected.size > 0 ? `Continue with ${selected.size} product${selected.size !== 1 ? "s" : ""}` : "Skip")}
          </button>
        </>
      )}
    </div>
  );
}
