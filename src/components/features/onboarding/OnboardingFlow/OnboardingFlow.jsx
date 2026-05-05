"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { useOnboarding } from "@/hooks";
import { PageTransition } from "@/components/ui/PageTransition";
import StepProgress from "./StepProgress";
import WebsiteUrlStep from "./steps/WebsiteUrlStep";
import SelectProductsStep from "./steps/SelectProductsStep";
import ShopifyMarginStep from "./steps/ShopifyMarginStep";
import ConnectMetaStep from "./steps/ConnectMetaStep";
import ConfirmBusinessStep from "./steps/ConfirmBusinessStep";
import useBackgroundImport from "@/hooks/onboarding/useBackgroundImport";
import useBackgroundShopifyHydration from "@/hooks/onboarding/useBackgroundShopifyHydration";
import ImportStatusBanner from "./steps/ImportStatusBanner";

/*
 * Step sequence (dynamic):
 *   Shopify:     website-url → shopify-products → shopify-margin → connect-meta → confirm
 *   Non-Shopify: website-url → connect-meta → confirm
 *
 * Brand kit (colors, fonts, logo, business info) auto-resolves from Firecrawl
 * in the background. Image classification is always skipped — Shopify users
 * curate their products, non-Shopify users can upload images later from the
 * Assets panel. Logo extraction still runs because it's independent of the
 * image classification step.
 */
function buildSteps(state) {
  const steps = ["website-url"];
  if (state.shopify?.connected) {
    steps.push("shopify-products", "shopify-margin");
  }
  steps.push("connect-meta", "confirm");
  return steps;
}

const SCROLLABLE_STEPS = new Set(["shopify-products", "confirm"]);

export default function OnboardingFlow() {
  const router = useRouter();
  const { state, updateState, completeOnboarding, loading } = useOnboarding();
  const brandImport = useBackgroundImport();
  const shopifyHydrate = useBackgroundShopifyHydration();
  const directionRef = useRef("forward");
  // Ref-based fallback: survives SWR revalidation that might temporarily clear state
  const websiteUrlRef = useRef(state.websiteUrl || null);
  const localSelectedProductsRef = useRef(null);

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

  // When the user changes URL or swaps Shopify stores at step 1, any in-step
  // selections from the previous flow are stale (different products). Clear
  // local + DB state so subsequent steps render against the new site cleanly.
  const resetFlowSelections = async () => {
    localSelectedProductsRef.current = null;
    if (state.selectedProductIds) {
      await updateState({ selectedProductIds: null });
    }
  };

  const handleShopifyConnect = async (shopDomain, websiteUrl) => {
    const isDifferentShop = state.shopify?.shopDomain && state.shopify.shopDomain !== shopDomain;
    const isDifferentUrl = state.websiteUrl && state.websiteUrl !== websiteUrl;
    if (isDifferentShop || isDifferentUrl) await resetFlowSelections();

    websiteUrlRef.current = websiteUrl;
    await updateState({
      shopify: { connected: true, shopDomain, skipped: false },
      websiteUrl,
      currentStep: 2,
    });
    // skip_images:true everywhere — image classification is no longer surfaced
    // in onboarding. Shopify users curate products, non-Shopify users upload
    // later from Assets. Logo extraction still runs (gated separately).
    brandImport.startImport(websiteUrl || `https://${shopDomain}`, { skip_images: true });
    shopifyHydrate.startHydration();
  };

  const handleWebsiteUrl = async (url) => {
    const isDifferentUrl = state.websiteUrl && state.websiteUrl !== url;
    const wasShopify = state.shopify?.connected;
    if (isDifferentUrl || wasShopify) await resetFlowSelections();

    websiteUrlRef.current = url;
    await updateState({
      websiteUrl: url,
      shopify: { connected: false, shopDomain: null, skipped: true },
      currentStep: 2,
    });
    brandImport.startImport(url, { skip_images: true });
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
    localSelectedProductsRef.current = selectedProductIds;
    await updateState({ selectedProductIds });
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
    try { sessionStorage.removeItem("blot:pendingConvId"); } catch {}
    try { sessionStorage.setItem("blot:welcomeFlow", "true"); } catch {}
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
  const showImportBanner = currentStepId === "connect-meta" && brandImport.status !== "idle";
  const isScrollable = SCROLLABLE_STEPS.has(currentStepId);

  return (
    <div className="w-full h-full relative">
      <div className="absolute top-8 left-0 right-0 z-10 flex justify-center pointer-events-none">
        <div className="relative w-full max-w-lg px-6 flex items-center justify-center">
          {currentStep > 1 && (
            <button
              onClick={goToPrev}
              className="absolute left-6 text-sm text-slate/70 hover:text-ink transition-colors pointer-events-auto"
              aria-label="Back"
            >
              &larr; Back
            </button>
          )}
          <div className="pointer-events-auto">
            <StepProgress currentStep={currentStep} totalSteps={totalSteps} />
          </div>
        </div>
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
                initialSelectedIds={localSelectedProductsRef.current}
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
            {currentStepId === "confirm" && (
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
