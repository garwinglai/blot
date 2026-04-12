"use client";

import { useState, useCallback, useEffect } from "react";
import { mutate } from "swr";
import { AnimatePresence, motion } from "motion/react";
import { useBrandKit } from "@/hooks";
import { ErrorWithRetry } from "./ImportStatus";
import { ReviewSkeleton } from "./ReviewSkeleton";
import BrandReviewContent from "./BrandReviewContent";
import HydrationSummaryBanner from "./HydrationSummaryBanner";
import ImportSummaryBanner from "./ImportSummaryBanner";
import useShopifyData from "@/hooks/onboarding/useShopifyData";
import useGapFill from "@/hooks/onboarding/useGapFill";
import useDescriptionGeneration from "@/hooks/onboarding/useDescriptionGeneration";

export default function ConfirmBusinessStep({ brandImport, shopifyHydrate, importUrl, onComplete, onBack }) {
  const brandKit = useBrandKit();
  const [submitting, setSubmitting] = useState(false);
  const { data: shopifyData } = useShopifyData(!!shopifyHydrate);

  const gapFill = useGapFill(brandImport, shopifyHydrate);
  useDescriptionGeneration(brandKit, shopifyHydrate, shopifyData?.products);
  const isGapFilling = gapFill.status === "running";

  useEffect(() => {
    if (shopifyHydrate?.status === "done") mutate("shopify-data");
  }, [shopifyHydrate?.status]);

  const handleComplete = useCallback(async () => {
    setSubmitting(true);
    try {
      await onComplete();
    } catch {
      setSubmitting(false);
    }
  }, [onComplete]);

  const hasSource = !!importUrl;
  const isImporting = brandImport.status === "importing";
  const isError = brandImport.status === "error";
  const isLoading = brandKit.loading || (hasSource && isImporting);
  const businessComplete = brandKit.business?.business_name?.trim() && brandKit.business?.industry?.trim() && brandKit.business?.business_description?.trim();
  const canSubmit = hasSource
    ? !isLoading && !isImporting && !isGapFilling && !submitting
    : !submitting && !!businessComplete;

  return (
    <div>
      <button onClick={onBack} className="mb-4 text-sm text-slate/60 hover:text-slate transition-colors">
        &larr; Back
      </button>
      <div className="text-center mb-8">
        <h1 className="text-2xl font-semibold text-ink mb-2">Review your brand</h1>
        <p className="text-slate text-sm">
          {isImporting
            ? "Almost there — finishing up your brand analysis."
            : isError
              ? "Something went wrong during brand analysis."
              : brandKit.loading
                ? "Preparing your brand details..."
                : hasSource
                  ? "Review and edit your brand details."
                  : "Tell us about your business to get started."}
        </p>
      </div>

      {isError ? (
        <ErrorWithRetry error={brandImport.error} importUrl={importUrl} onRetry={() => brandImport.startImport(importUrl)} />
      ) : (
        <AnimatePresence mode="wait">
          {isLoading ? (
            <motion.div
              key="skeleton"
              initial={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
            >
              <ReviewSkeleton progress={brandImport.progress} />
            </motion.div>
          ) : (
            <motion.div
              key="content"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.3 }}
            >
              <div className="space-y-8">
                <BrandReviewContent brandKit={brandKit} isGapFilling={isGapFilling} />
                {hasSource && !shopifyHydrate && (
                  <>
                    <div className="border-t border-silver/40" />
                    <ImportSummaryBanner brandImport={brandImport} />
                  </>
                )}
                {shopifyHydrate && (
                  <>
                    <div className="border-t border-silver/40" />
                    <HydrationSummaryBanner shopifyHydrate={shopifyHydrate} shopifyData={shopifyData} />
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {/* Floating footer */}
      {!isError && !isLoading && (
        <div className="sticky bottom-0 pt-4 pb-2 bg-gradient-to-t from-paper via-paper to-transparent">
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
