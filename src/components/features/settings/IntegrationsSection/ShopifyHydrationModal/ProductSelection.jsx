"use client";

import { useState, useRef, useMemo } from "react";
import { mutate } from "swr";
import ProductCard from "@/components/features/onboarding/OnboardingFlow/steps/SelectProductsStep/ProductCard";

const MAX_SELECTED = 20;

export default function ProductSelection({ hydration, onContinue }) {
  const [selected, setSelected] = useState(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [saveProgress, setSaveProgress] = useState(null);
  const initializedRef = useRef(false);

  // Loading covers idle (haven't started yet) and hydrating (in flight) so we
  // never flash an empty state before the fetch has had a chance to resolve.
  const status = hydration?.status;
  const loading = status === "idle" || status === "hydrating" || status === "streaming";
  const hydratedProducts = hydration?.result?.products?.products || [];
  const isEmpty = !loading && hydratedProducts.length === 0;

  // Reshape to the contract ProductCard expects, mirroring SelectProductsStep.
  const products = useMemo(
    () =>
      hydratedProducts.map((p) => ({
        ...p,
        shopify_product_id: p.id,
        image_url: p.image || null,
        price_cents:
          p.variants?.[0]?.price != null
            ? Math.round(parseFloat(p.variants[0].price) * 100)
            : null,
      })),
    [hydratedProducts]
  );

  // First populated render — preselect everything up to the cap so the user
  // can refine instead of starting from zero.
  if (!initializedRef.current && products.length > 0) {
    setSelected(new Set(products.slice(0, MAX_SELECTED).map((p) => p.shopify_product_id)));
    initializedRef.current = true;
  }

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
      setSelected(new Set(products.slice(0, MAX_SELECTED).map((p) => p.shopify_product_id)));
    }
  };

  const handleContinue = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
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

      setSaveProgress(
        selectedProducts.length > 0 ? `Importing ${selectedProducts.length} products...` : "Saving..."
      );
      const selectRes = await fetch("/api/onboarding/select-products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ products: payload }),
      });
      const selectData = await selectRes.json().catch(() => ({}));
      const idMap = selectData?.idMap || {};

      const imagesToSave = selectedProducts.filter((p) => p.image_url);
      if (imagesToSave.length > 0) {
        const images = imagesToSave.map((p) => ({
          imageUrl: p.image_url,
          fileName: `Product_${(p.title || "Product").replace(/[^a-zA-Z0-9\s-]/g, "").replace(/\s+/g, "_").slice(0, 40)}`,
          category: "product",
          description: p.title,
          sourceUrl: p.image_url,
          productDbId: idMap[p.shopify_product_id] || null,
        }));
        await fetch("/api/assets/save-selected", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ images }),
        });
        mutate("assets");
      }

      mutate("shopify-data");
      mutate("shopify-products");
      onContinue();
    } catch {
      setSubmitting(false);
      setSaveProgress(null);
    }
  };

  const totalAvailable = products.length;
  const selectableCount = Math.min(totalAvailable, MAX_SELECTED);
  const allSelected = selected.size === selectableCount && totalAvailable > 0;

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 text-sm text-slate py-8">
        <div className="w-4 h-4 border-2 border-plum border-t-transparent rounded-full animate-spin" />
        <span>Fetching products...</span>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className="text-center py-4">
        <p className="text-sm text-slate/60 mb-4">No products found in your Shopify store.</p>
        <button
          onClick={onContinue}
          className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors"
        >
          Continue
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs text-slate">
          {selected.size} of {selectableCount} selected
          {totalAvailable > MAX_SELECTED && (
            <span className="text-slate/50"> ({totalAvailable} in store)</span>
          )}
        </span>
        <div className="flex items-center gap-3">
          {totalAvailable > MAX_SELECTED && selected.size >= MAX_SELECTED && (
            <span className="text-xs text-apricot">Max {MAX_SELECTED}</span>
          )}
          <button
            onClick={handleSelectAll}
            className="text-xs text-plum hover:text-plum/80 font-medium transition-colors"
          >
            {allSelected ? "Deselect all" : "Select all"}
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[40vh] overflow-y-auto pb-4">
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
        className="w-full mt-3 px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {saveProgress ||
          (selected.size > 0
            ? `Import ${selected.size} product${selected.size !== 1 ? "s" : ""}`
            : "Skip")}
      </button>
    </div>
  );
}
