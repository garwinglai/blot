"use client";

import { useRouter } from "next/navigation";
import { useOnboarding } from "@/hooks";
import { PageTransition } from "@/components/ui/PageTransition";
import StepProgress from "./StepProgress";
import WebsiteUrlStep from "./steps/WebsiteUrlStep";
import ConnectMetaStep from "./steps/ConnectMetaStep";
import ConfirmBusinessStep from "./steps/ConfirmBusinessStep";
import useBackgroundImport from "@/hooks/onboarding/useBackgroundImport";
import useBackgroundShopifyHydration from "@/hooks/onboarding/useBackgroundShopifyHydration";


export default function OnboardingFlow() {
  const router = useRouter();
  const { state, updateState, completeOnboarding, loading } = useOnboarding();
  const brandImport = useBackgroundImport();
  const shopifyHydrate = useBackgroundShopifyHydration();


  if (loading) {
    return (
      <div className="flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const currentStep = state.currentStep || 1;

  const goToStep = async (step) => {
    await updateState({ currentStep: step });
  };

  // Shopify detected + OAuth completed: start both background jobs
  const handleShopifyConnect = async (shopDomain, websiteUrl) => {
    await updateState({
      shopify: { connected: true, shopDomain, skipped: false },
      websiteUrl,
      currentStep: 2,
    });
    // Brand import uses custom domain (better for brand analysis), skip price scraping (API has real data)
    brandImport.startImport(websiteUrl || `https://${shopDomain}`, { skipPriceScraping: true });
    shopifyHydrate.startHydration();
  };

  // Non-Shopify: brand import only
  const handleWebsiteUrl = async (url) => {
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

  const handleMetaConnect = async (adAccountId, pixelStatus) => {
    await updateState({
      meta: { connected: true, adAccountId, pixelStatus, skipped: false },
      currentStep: 3,
    });
  };

  const handleMetaSkip = async () => {
    await updateState({
      meta: { connected: false, adAccountId: null, pixelStatus: null, skipped: true },
      currentStep: 3,
    });
  };

  const handleComplete = async () => {
    await updateState({ businessConfirmed: true });
    await completeOnboarding();
    router.replace("/home");
  };

  const stepProps = { state, updateState };
  const importUrl = state.websiteUrl || (state.shopify?.shopDomain ? `https://${state.shopify.shopDomain}` : null);

  return (
    <div className="w-full h-full relative">
      <div className="absolute top-8 left-0 right-0 flex justify-center z-10">
        <StepProgress currentStep={currentStep} />
      </div>
      <div className={`h-full flex justify-center ${currentStep === 3 ? "items-start pt-24 pb-8" : "items-center"}`}>
        <div className="w-full max-w-lg px-6">
          <PageTransition key={currentStep}>
            {currentStep === 1 && (
              <WebsiteUrlStep
                {...stepProps}
                onConnect={handleShopifyConnect}
                onWebsiteUrl={handleWebsiteUrl}
                onSkip={handleShopifySkip}
              />
            )}
            {currentStep === 2 && (
              <ConnectMetaStep
                {...stepProps}
                onConnect={handleMetaConnect}
                onSkip={handleMetaSkip}
                onBack={() => goToStep(1)}
                brandImport={brandImport}
              />
            )}
            {currentStep === 3 && (
              <ConfirmBusinessStep
                {...stepProps}
                brandImport={brandImport}
                shopifyHydrate={state.shopify?.connected ? shopifyHydrate : null}
                importUrl={importUrl}
                onComplete={handleComplete}
                onBack={() => goToStep(2)}
              />
            )}
          </PageTransition>
        </div>
      </div>
    </div>
  );
}
