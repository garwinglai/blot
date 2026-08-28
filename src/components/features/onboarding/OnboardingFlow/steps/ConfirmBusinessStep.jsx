"use client";

import { useState, useCallback, useEffect } from "react";
import { mutate } from "swr";
import { AnimatePresence, motion } from "motion/react";
import { useBrandKit } from "@/hooks";
import { ErrorWithRetry } from "./ImportStatus";
import { ReviewSkeleton } from "./ReviewSkeleton";
import BrandReviewContent from "./BrandReviewContent";
import RequiredChecklist from "./RequiredChecklist";
import useShopifyData from "@/hooks/onboarding/useShopifyData";
import useGapFill from "@/hooks/onboarding/useGapFill";
import useDescriptionGeneration from "@/hooks/onboarding/useDescriptionGeneration";

export default function ConfirmBusinessStep({ brandImport, shopifyHydrate, importUrl, onComplete, onBack }) {
  const brandKit = useBrandKit();
  const [submitting, setSubmitting] = useState(false);
  // Industry confirmation — required when the industry was AI-prefilled (via
  // Firecrawl import). Meta's special_ad_categories routing depends on this
  // being accurate, so we refuse to auto-accept a classifier pick.
  const [industryConfirmed, setIndustryConfirmed] = useState(false);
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
  const isHydrating = !!shopifyHydrate && shopifyHydrate.status && shopifyHydrate.status !== "done" && shopifyHydrate.status !== "error";
  const isLoading = brandKit.loading || (hasSource && isImporting);
  // Any background work still in progress — import, gap-fill, Shopify hydration.
  // While ANY of these are running, fields can still change under the user's
  // eyes, so the "Looks good" button stays hidden (shown as loading) instead
  // of rendered-but-disabled, which reads as an error state.
  const backgroundWorkInProgress = isImporting || isGapFilling || isHydrating;
  const nameFilled = !!brandKit.business?.business_name?.trim();
  const descriptionFilled = !!brandKit.business?.business_description?.trim();
  const industryPresent = !!brandKit.business?.industry?.trim();
  // No URL analyzed means nothing was scraped, so the review collapses to the
  // two fields Blot can't start without: the business name and the industry
  // (which drives Meta's special ad categories). Asking someone to hand-write
  // a description, audience, palette and voice before they've seen the product
  // is the highest-friction moment in onboarding for zero payoff.
  const essentialsOnly = !hasSource;
  const businessComplete = nameFilled && industryPresent && (essentialsOnly || descriptionFilled);
  // Industry needs confirmation if it was AI-prefilled (user imported a URL)
  // AND the user hasn't clicked on the picker to re-pick (IndustryDropdown
  // auto-confirms on manual pick). We gate Continue on confirmation so a
  // wrong classifier result doesn't sail through to Meta compliance later.
  const needsIndustryConfirm = hasSource && industryPresent && !industryConfirmed;
  // Highlight empty required fields once loading is done so the user sees
  // exactly what's blocking the "Looks good" button. Not shown during gap-fill
  // or initial import — fields may still be populating.
  const missingFields = (!isLoading && !backgroundWorkInProgress)
    ? new Set([
        ...(!nameFilled ? ["business_name"] : []),
        ...(!descriptionFilled && !essentialsOnly ? ["business_description"] : []),
        ...(!industryPresent ? ["industry"] : []),
      ])
    : undefined;
  const canSubmit = !submitting
    && !isLoading
    && !backgroundWorkInProgress
    && !!businessComplete
    && !needsIndustryConfirm;

  return (
    <div>
      {!isLoading && !isError && (
        <RequiredChecklist
          nameFilled={nameFilled}
          descriptionFilled={descriptionFilled}
          showDescription={!essentialsOnly}
          industryFilled={industryPresent}
          showIndustryConfirm={hasSource && industryPresent}
          industryConfirmed={industryConfirmed}
        />
      )}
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
                <BrandReviewContent
                  brandKit={brandKit}
                  isGapFilling={isGapFilling}
                  needsIndustryConfirm={hasSource && industryPresent}
                  industryConfirmed={industryConfirmed}
                  onIndustryConfirmedChange={setIndustryConfirmed}
                  missingFields={missingFields}
                  essentialsOnly={essentialsOnly}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {/* Floating footer — while any background work is still running we show
          a loading row instead of a disabled button, so the user doesn't read
          the greyed-out state as an error. Once everything's done, the button
          appears and is only disabled if a specific gate (e.g. industry
          confirmation) is still missing. */}
      {!isError && !isLoading && (
        <div className="sticky bottom-0 pt-4 pb-2 bg-paper">
          {backgroundWorkInProgress ? (
            <div className="w-full px-4 py-3 rounded-lg border border-slate/15 bg-paper flex items-center justify-center gap-2 text-sm text-slate">
              <div className="w-4 h-4 border-2 border-slate/30 border-t-ink rounded-full animate-spin" />
              {isGapFilling ? "Filling in missing details..." : isHydrating ? "Syncing your products..." : "Finishing up..."}
            </div>
          ) : (
            <>
              <button
                onClick={handleComplete}
                disabled={!canSubmit}
                className="w-full px-4 py-3 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {submitting ? "Setting up..." : "Looks good!"}
              </button>
              {/* A greyed-out button with no reason reads as broken. Name the
                  one gate people actually hit: the industry checkbox, which
                  sits off to the side and is easy to scroll past. */}
              {needsIndustryConfirm && businessComplete && (
                <p className="mt-2 text-center text-[12px] text-ink/70">
                  Confirm your industry to continue.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
