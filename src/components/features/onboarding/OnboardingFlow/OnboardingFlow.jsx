"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useOnboarding } from "@/hooks";
import { PageTransition } from "@/components/ui/PageTransition";
import StepProgress from "./StepProgress";
import WebsiteUrlStep from "./steps/WebsiteUrlStep";
import SelectProductsStep from "./steps/SelectProductsStep";
import ShopifyMarginStep from "./steps/ShopifyMarginStep";
import ConnectMetaStep from "./steps/ConnectMetaStep";
import ConnectCanvaStep from "./steps/ConnectCanvaStep";
import SelectScrapedImagesStep from "./steps/SelectScrapedImagesStep";
import BrandSourceStep from "./steps/BrandSourceStep";
import ConfirmBusinessStep from "./steps/ConfirmBusinessStep";
import useBackgroundImport from "@/hooks/onboarding/useBackgroundImport";
import useBackgroundShopifyHydration from "@/hooks/onboarding/useBackgroundShopifyHydration";
import useBrandSourceCollection from "@/hooks/onboarding/useBrandSourceCollection";
import ImportStatusBanner from "./steps/ImportStatusBanner";

/*
 * Step sequence (dynamic):
 *   website-url → [shopify-products → shopify-margin] → connect-meta → connect-canva → brand-source → [scraped-images] → review
 * "shopify-products" and "shopify-margin" included only if Shopify connected.
 * "scraped-images" included only if brand import found product/lifestyle images.
 */
function buildSteps(state) {
  const steps = ["website-url"];
  if (state.shopify?.connected) steps.push("shopify-products", "shopify-margin");
  steps.push("connect-meta", "connect-canva", "brand-source");
  if (state.websiteUrl) steps.push("scraped-images");
  steps.push("review");
  return steps;
}

const SCROLLABLE_STEPS = new Set(["shopify-products", "scraped-images", "brand-source", "review"]);

export default function OnboardingFlow() {
  const router = useRouter();
  const { state, updateState, completeOnboarding, loading } = useOnboarding();
  const brandImport = useBackgroundImport();
  const shopifyHydrate = useBackgroundShopifyHydration();
  const [canvaBrandData, setCanvaBrandData] = useState(null);
  const [canvaImportState, setCanvaImportState] = useState(null);
  const [localSelectedProducts, setLocalSelectedProducts] = useState(null);
  const [resolvedBrand, setResolvedBrand] = useState(null);
  const [selectedImageUrls, setSelectedImageUrls] = useState(null);
  const [brandChoices, setBrandChoices] = useState(null);
  const directionRef = useRef("forward");
  // Ref-based fallback: survives SWR revalidation that might temporarily clear state
  const websiteUrlRef = useRef(state.websiteUrl || null);

  const { brandSources, loading: brandSourcesLoading, sourceStatus } = useBrandSourceCollection(
    brandImport,
    state.shopify?.connected ? shopifyHydrate : null,
    canvaBrandData
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const steps = buildSteps(state);
  const currentStep = Math.min(state.currentStep || 1, steps.length);
  const currentStepId = steps[currentStep - 1];
  const totalSteps = steps.length;

  const goToNext = async () => {
    directionRef.current = "forward";
    return updateState({ currentStep: currentStep + 1 });
  };
  const goToPrev = async () => {
    directionRef.current = "backward";
    return updateState({ currentStep: Math.max(1, currentStep - 1) });
  };

  // Step 1 handlers — always set explicit currentStep: 2
  const handleShopifyConnect = async (shopDomain, websiteUrl) => {
    websiteUrlRef.current = websiteUrl;
    await updateState({
      shopify: { connected: true, shopDomain, skipped: false },
      websiteUrl,
      currentStep: 2,
    });
    brandImport.startImport(websiteUrl || `https://${shopDomain}`);
    shopifyHydrate.startHydration();
  };

  const handleWebsiteUrl = async (url) => {
    websiteUrlRef.current = url;
    await updateState({
      websiteUrl: url,
      shopify: { connected: false, shopDomain: null, skipped: true },
      currentStep: 2,
    });
    brandImport.startImport(url);
  };

  const handleShopifySkip = async () => {
    await updateState({
      shopify: { connected: false, shopDomain: null, skipped: true },
      currentStep: 2,
    });
  };

  // Resume forward from step 1 when URL hasn't changed — skip re-detection & re-import
  const handleResumeForward = async () => {
    directionRef.current = "forward";
    await updateState({ currentStep: 2 });
  };

  const handleMetaConnect = async (adAccountId, pixelStatus) => {
    await updateState({ meta: { connected: true, adAccountId, pixelStatus, skipped: false } });
  };

  const handleMetaSkip = async () => {
    await updateState({ meta: { connected: false, adAccountId: null, pixelStatus: null, skipped: true } });
  };

  const handleProductsContinue = async (selectedProductIds) => {
    setLocalSelectedProducts(selectedProductIds);
    await updateState({ selectedProductIds });
    await goToNext();
  };

  const handleBrandResolve = async (resolved) => {
    setResolvedBrand(resolved);
    // Save resolved brand to API
    if (resolved.colors || resolved.fonts) {
      try {
        await fetch("/api/brand-kit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(resolved.colors && { brand_colors: resolved.colors }),
            ...(resolved.fonts && { typography_styles: resolved.fonts }),
          }),
        });
      } catch {}
    }
    await goToNext();
  };

  const handleSkipOnboarding = async () => {
    await completeOnboarding();
    try { sessionStorage.removeItem("blot:pendingConvId"); } catch {}
    try { sessionStorage.setItem("blot:welcomeFlow", "true"); } catch {}
    router.replace("/home");
  };

  const handleComplete = async () => {
    await updateState({ businessConfirmed: true });
    await completeOnboarding();
    // Clear any stale conversation ID so /home lands on the welcome view,
    // not a previously-active chat that looks like a stream is running.
    try { sessionStorage.removeItem("blot:pendingConvId"); } catch {}
    // Signal PersistentChatPanel to show the welcome flow on first entry.
    try { sessionStorage.setItem("blot:welcomeFlow", "true"); } catch {}
    // Prime SWR cache so the getting-started checklist shows on first /home render.
    // Without this, the DB write from completeOnboarding may not be readable
    // by the time useGettingStarted fires on /home (Supabase pooling lag).
    try {
      const res = await fetch("/api/getting-started");
      if (res.ok) {
        const swr = await import("swr");
        const data = await res.json();
        swr.mutate("getting-started", data, false);
      }
    } catch {}
    router.replace("/home");
  };

  const stepProps = { state, updateState };
  const importUrl = state.websiteUrl || (state.shopify?.shopDomain ? `https://${state.shopify.shopDomain}` : null);
  const showImportBanner = (currentStepId === "connect-meta" || currentStepId === "connect-canva") && brandImport.status !== "idle";
  const isScrollable = SCROLLABLE_STEPS.has(currentStepId);

  return (
    <div className="w-full h-full relative">
      <div className="absolute top-8 left-0 right-0 flex justify-center z-10">
        <StepProgress currentStep={currentStep} totalSteps={totalSteps} />
      </div>
      {showImportBanner && (
        <div className="absolute top-20 left-0 right-0 flex justify-center z-10">
          <ImportStatusBanner status={brandImport.status} />
        </div>
      )}
      <div className={`h-full flex justify-center ${isScrollable ? "items-start pt-24 pb-8" : "items-center"}`}>
        <div className="w-full max-w-lg px-6">
          <PageTransition key={currentStepId}>
            {currentStepId === "website-url" && (
              <WebsiteUrlStep
                {...stepProps}
                initialUrl={state.websiteUrl || websiteUrlRef.current}
                onConnect={handleShopifyConnect}
                onWebsiteUrl={handleWebsiteUrl}
                onSkip={handleShopifySkip}
                onResumeForward={handleResumeForward}
              />
            )}
            {currentStepId === "shopify-products" && (
              <SelectProductsStep
                shopifyHydrate={shopifyHydrate}
                onContinue={handleProductsContinue}
                onBack={goToPrev}
                initialSelectedIds={localSelectedProducts}
              />
            )}
            {currentStepId === "shopify-margin" && (
              <ShopifyMarginStep
                shopifyHydrate={shopifyHydrate}
                onContinue={goToNext}
                onBack={goToPrev}
              />
            )}
            {currentStepId === "connect-meta" && (
              <ConnectMetaStep
                {...stepProps}
                onConnect={handleMetaConnect}
                onSkip={handleMetaSkip}
                onContinue={goToNext}
                onBack={goToPrev}
              />
            )}
            {currentStepId === "connect-canva" && (
              <ConnectCanvaStep
                {...stepProps}
                onCanvaData={setCanvaBrandData}
                onContinue={goToNext}
                onBack={goToPrev}
                canvaImportState={canvaImportState}
                onCanvaImportStateChange={setCanvaImportState}
              />
            )}
            {currentStepId === "scraped-images" && (
              <SelectScrapedImagesStep
                classifiedImages={brandImport.classifiedImages}
                brandImportStatus={brandImport.status}
                importProgress={brandImport.progress}
                onContinue={goToNext}
                onBack={goToPrev}
                direction={directionRef.current}
                initialSelected={selectedImageUrls}
                onSelectionChange={setSelectedImageUrls}
              />
            )}
            {currentStepId === "brand-source" && (
              <BrandSourceStep
                brandSources={brandSources}
                loading={brandSourcesLoading}
                sourceStatus={sourceStatus}
                onResolve={handleBrandResolve}
                onBack={goToPrev}
                websiteUrl={state.websiteUrl}
                direction={directionRef.current}
                initialChoices={brandChoices}
                onChoicesChange={setBrandChoices}
              />
            )}
            {currentStepId === "review" && (
              <ConfirmBusinessStep
                brandImport={brandImport}
                shopifyHydrate={state.shopify?.connected ? shopifyHydrate : null}
                importUrl={importUrl}
                onComplete={handleComplete}
                onBack={goToPrev}
              />
            )}
          </PageTransition>
        </div>
      </div>
      <button
        onClick={handleSkipOnboarding}
        className="fixed bottom-6 right-6 text-sm text-plum/70 hover:text-plum transition-colors cursor-pointer z-50"
      >
        Skip and visit Blot &rarr;
      </button>
    </div>
  );
}
