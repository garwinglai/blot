"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { mutate } from "swr";
import useShopifyData from "@/hooks/onboarding/useShopifyData";
import ProductCard from "@/components/features/onboarding/OnboardingFlow/steps/SelectProductsStep/ProductCard";

const MAX_SELECTED = 20;

export default function ProductSelection({ hydrationDone, onContinue }) {
  const [selected, setSelected] = useState(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [saveProgress, setSaveProgress] = useState(null);
  const [shopifyImages, setShopifyImages] = useState({});
  const { data: shopifyData, isLoading } = useShopifyData(true);
  const initializedRef = useRef(false);

  // Re-fetch when hydration completes
  useEffect(() => {
    if (hydrationDone) mutate("shopify-data");
  }, [hydrationDone]);

  const dbProducts = shopifyData?.products || [];
  const loading = isLoading || !hydrationDone;
  const isEmpty = !loading && dbProducts.length === 0;

  // Fetch Shopify API thumbnails for products without linked asset images
  useEffect(() => {
    if (dbProducts.length === 0) return;
    const needsImages = dbProducts.some((p) => !p.default_image_url);
    if (!needsImages) return;

    fetch("/api/shopify/products?refresh=true&check=products")
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        if (!data?.products) return;
        const map = {};
        for (const p of data.products) {
          if (p.image_url) map[p.id] = p.image_url;
        }
        setShopifyImages(map);
      })
      .catch(() => {});
  }, [dbProducts]);

  // Merge DB products with Shopify API thumbnails
  const products = useMemo(() =>
    dbProducts.map((p) => ({
      ...p,
      image_url: p.default_image_url || shopifyImages[p.shopify_product_id] || null,
    })),
    [dbProducts, shopifyImages]
  );

  // Pre-populate from DB
  useEffect(() => {
    if (!initializedRef.current && products.length > 0) {
      const preSelected = new Set(
        products.filter((p) => p.selected_for_import).map((p) => p.shopify_product_id)
      );
      if (preSelected.size > 0) setSelected(preSelected);
      initializedRef.current = true;
    }
  }, [products]);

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
      const productIds = [...selected];
      await fetch("/api/onboarding/select-products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productIds }),
      });

      const selectedProducts = products.filter((p) => selected.has(p.shopify_product_id) && p.image_url);
      if (selectedProducts.length > 0) {
        setSaveProgress(`Importing ${selectedProducts.length} images...`);
        const images = selectedProducts.map((p) => ({
          imageUrl: p.image_url,
          fileName: `Product_${(p.title || "Product").replace(/[^a-zA-Z0-9\s-]/g, "").replace(/\s+/g, "_").slice(0, 40)}`,
          category: "product",
          description: p.title,
          sourceUrl: p.image_url,
          priceCents: p.price_cents,
          productDbId: p.id,
        }));
        await fetch("/api/assets/save-selected", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ images }),
        });
        mutate("assets");
        mutate("shopify-products");
      }
      onContinue();
    } catch {
      setSubmitting(false);
      setSaveProgress(null);
    }
  };

  const allSelected = selected.size === Math.min(products.length, MAX_SELECTED) && products.length > 0;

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
        <p className="text-sm text-slate/60 mb-4">No products with images found.</p>
        <button onClick={onContinue} className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors">
          Continue
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs text-slate">{selected.size} of {MAX_SELECTED} selected</span>
        <div className="flex items-center gap-3">
          {selected.size >= MAX_SELECTED && <span className="text-xs text-apricot">Maximum reached</span>}
          <button onClick={handleSelectAll} className="text-xs text-plum hover:text-plum/80 font-medium transition-colors">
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
        {saveProgress || (selected.size > 0 ? `Import ${selected.size} product${selected.size !== 1 ? "s" : ""}` : "Skip")}
      </button>
    </div>
  );
}
