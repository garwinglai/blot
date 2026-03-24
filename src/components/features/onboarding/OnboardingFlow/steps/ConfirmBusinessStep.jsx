"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { mutate } from "swr";
import { ImportProgress, ErrorWithRetry } from "./ImportStatus";
import BusinessForm from "./BusinessForm";
import BrandPreviewSection from "./BrandPreviewSection";
import HydrationSummaryBanner from "./HydrationSummaryBanner";
import useShopifyData from "@/hooks/onboarding/useShopifyData";

export default function ConfirmBusinessStep({ brandImport, shopifyHydrate, importUrl, onComplete, onBack }) {
  const [business, setBusiness] = useState({ name: "", industry: "", description: "" });
  const [colors, setColors] = useState({ primary: [null], secondary: [null] });
  const [loaded, setLoaded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const brandKitRef = useRef(null);
  const descGenerated = useRef(false);

  const { data: shopifyData } = useShopifyData(!!shopifyHydrate);

  // Re-fetch shopify-data SWR when hydration completes
  useEffect(() => {
    if (shopifyHydrate?.status === "done") mutate("shopify-data");
  }, [shopifyHydrate?.status]);

  // Reset when brand import restarts
  useEffect(() => {
    if (brandImport.status === "importing") {
      setLoaded(false);
      brandKitRef.current = null;
      descGenerated.current = false;
    }
  }, [brandImport.status]);

  // Unified loading: fetch brand kit + generate description before showing form
  useEffect(() => {
    if (loaded || brandImport.status === "importing") return;
    loadAllData();
  }, [brandImport.status, loaded, shopifyData?.products]);

  const loadAllData = async () => {
    // Step 1: Fetch brand kit (cache to avoid re-fetching when shopifyData arrives)
    if (!brandKitRef.current) {
      try {
        const res = await fetch("/api/brand-kit");
        if (res.ok) brandKitRef.current = await res.json();
      } catch {}
    }

    const data = brandKitRef.current;
    const biz = {
      name: data?.business?.business_name || "",
      industry: data?.business?.industry || "",
      description: data?.business?.business_description || "",
    };

    // Step 2: Generate description if empty and Shopify connected
    if (!biz.description.trim() && !!shopifyHydrate && !descGenerated.current) {
      if (!shopifyData?.products?.length) return; // Wait for shopify data — effect re-runs when it arrives
      descGenerated.current = true;
      try {
        const res = await fetch("/api/onboarding/generate-description", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            business_name: biz.name,
            industry: biz.industry,
            products: shopifyData.products.slice(0, 10),
          }),
        });
        if (res.ok) {
          const { description } = await res.json();
          if (description?.trim()) biz.description = description;
        }
      } catch {}
    }

    // Step 3: Set all state at once — form appears with everything populated
    setBusiness(biz);
    if (data?.brand_colors) setColors(data.brand_colors);
    setLoaded(true);
  };

  const handleColorUpdate = async (newColors) => {
    setColors(newColors);
    try {
      await fetch("/api/brand-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brand_colors: newColors }),
      });
    } catch {}
  };

  const handleComplete = useCallback(async () => {
    setSubmitting(true);
    try {
      await fetch("/api/brand-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          business: {
            business_name: business.name,
            industry: business.industry,
            business_description: business.description,
          },
        }),
      });
      await onComplete();
    } catch {
      setSubmitting(false);
    }
  }, [onComplete, business]);

  const handleBack = () => {
    const hasData = business.name || business.industry || business.description;
    if (hasData) {
      fetch("/api/brand-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          business: {
            business_name: business.name,
            industry: business.industry,
            business_description: business.description,
          },
        }),
      }).catch(() => {});
    }
    onBack();
  };

  const hasSource = !!importUrl;
  const isImporting = brandImport.status === "importing";
  const isError = brandImport.status === "error";
  const businessComplete = business.name.trim() && business.industry.trim() && business.description.trim();
  const canSubmit = hasSource
    ? loaded && !isImporting && !submitting
    : !submitting && !!businessComplete;

  return (
    <div>
      <button onClick={handleBack} className="mb-4 text-sm text-slate/60 hover:text-slate transition-colors">
        &larr; Back
      </button>
      <div className="text-center mb-8">
        <h1 className="text-2xl font-semibold text-ink mb-2">Review your brand</h1>
        <p className="text-slate text-sm">
          {isImporting
            ? "We're analyzing your brand — about 30 seconds to a few min."
            : isError
              ? "Something went wrong during brand analysis."
              : !loaded
                ? "Preparing your brand details..."
                : hasSource
                  ? "Review and edit your business details."
                  : "Tell us about your business to get started."}
        </p>
      </div>

      {isImporting ? (
        <ImportProgress progress={brandImport.progress} />
      ) : !loaded ? (
        <div className="flex items-center justify-center gap-2 text-sm text-slate py-8">
          <div className="w-4 h-4 border-2 border-plum border-t-transparent rounded-full animate-spin" />
          <span>Preparing your brand details...</span>
        </div>
      ) : isError ? (
        <ErrorWithRetry error={brandImport.error} importUrl={importUrl} onRetry={() => brandImport.startImport(importUrl)} />
      ) : (
        <div className="space-y-8">
          <BusinessForm business={business} setBusiness={setBusiness} hasSource={hasSource} />
          {hasSource && (
            <>
              <div className="border-t border-silver/40" />
              <BrandPreviewSection
                colors={colors}
                onUpdateColors={handleColorUpdate}
                shopifyProducts={shopifyData?.products || []}
              />
            </>
          )}
          {shopifyHydrate && (
            <>
              <div className="border-t border-silver/40" />
              <HydrationSummaryBanner shopifyHydrate={shopifyHydrate} shopifyData={shopifyData} />
            </>
          )}
          <button
            onClick={handleComplete}
            disabled={!canSubmit}
            className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {submitting ? "Setting up..." : "Looks good!"}
          </button>
        </div>
      )}
    </div>
  );
}
