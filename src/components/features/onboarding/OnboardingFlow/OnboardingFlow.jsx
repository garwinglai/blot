"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useOnboarding } from "@/hooks";
import { PageTransition } from "@/components/ui/PageTransition";
import StepProgress from "./StepProgress";
import WebsiteUrlStep from "./steps/WebsiteUrlStep";
import SelectProductsStep from "./steps/SelectProductsStep";
import ConnectMetaStep from "./steps/ConnectMetaStep";
import ConfirmBusinessStep from "./steps/ConfirmBusinessStep";
import SurveyStep from "./steps/SurveyStep";
import PaywallStep from "@/components/features/onboarding/PaywallStep";
import useBackgroundImport from "@/hooks/onboarding/useBackgroundImport";
import useBackgroundShopifyHydration from "@/hooks/onboarding/useBackgroundShopifyHydration";
import ImportStatusBanner from "./steps/ImportStatusBanner";
import { ACQUISITION_SOURCES, ADS_MANAGED_BY, MONTHLY_AD_BUDGETS } from "@/lib/onboarding/surveyOptions";
import { takePendingWebsite } from "@/lib/onboarding/pendingWebsite";

/*
 * Step sequence (dynamic):
 *   Shopify:     website-url → shopify-products → connect-meta → confirm
 *   Non-Shopify: website-url → connect-meta → confirm
 *   Both then:   survey-source → survey-manager → survey-budget → paywall
 *
 * The survey questions sit at the very end, after the user has already
 * invested in entering their business, so they're far more likely to answer.
 * They count separately from the setup steps ("Question 1 of 3") so the
 * finish line the user was promised doesn't quietly move.
 *
 * The paywall is the last screen, reached on every path — filled in or skipped
 * — and is the only step that carries no progress header, since it isn't setup
 * work and counting it would reopen the finish line.
 *
 * AOV + margin are NOT collected here — they're per-product fields, gathered
 * later via the StrategistProductPricingCard / product table. Business-level
 * AOV is auto-populated server-side from Shopify orders during hydration.
 *
 * Brand kit (colors, fonts, logo, business info) auto-resolves from Firecrawl
 * in the background. Image classification is always skipped — Shopify users
 * curate their products, non-Shopify users can upload images later from the
 * Assets panel. Logo extraction still runs because it's independent of the
 * image classification step.
 */
const SURVEY_STEPS = ["survey-source", "survey-manager", "survey-budget"];
const PAYWALL_STEP = "paywall";

function buildSetupSteps(state) {
  const steps = ["website-url"];
  if (state.shopify?.connected) {
    steps.push("shopify-products");
  }
  steps.push("connect-meta", "confirm");
  return steps;
}

// Top-aligned + scrollable. The survey cards are tall enough (6-7 options) to
// clip against the progress header on a short window if vertically centered.
const SCROLLABLE_STEPS = new Set([
  "shopify-products",
  "confirm",
  ...SURVEY_STEPS,
  PAYWALL_STEP,
]);

export default function OnboardingFlow() {
  const router = useRouter();
  const { state, updateState, completeOnboarding, loading } = useOnboarding();
  const brandImport = useBackgroundImport();
  const shopifyHydrate = useBackgroundShopifyHydration();
  const directionRef = useRef("forward");
  // Ref-based fallback: survives SWR revalidation that might temporarily clear state
  const websiteUrlRef = useRef(state.websiteUrl || null);
  const localSelectedProductsRef = useRef(null);

  // The website typed into the landing-page hero, handed over by cookie. Read
  // once, on the way in, so step 1 answers itself instead of asking a question
  // the user already answered. `undefined` means we haven't looked yet — the
  // step must not mount before we know, or it would render an empty field and
  // the hand-off would arrive too late to prefill it.
  const [heroUrl, setHeroUrl] = useState(undefined);
  const tookHeroUrl = useRef(false);
  useEffect(() => {
    if (tookHeroUrl.current) return;
    tookHeroUrl.current = true;
    setHeroUrl(takePendingWebsite());
  }, []);

  if (loading || heroUrl === undefined) {
    return (
      <div className="flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const setupSteps = buildSetupSteps(state);
  const steps = [...setupSteps, ...SURVEY_STEPS, PAYWALL_STEP];
  const currentStep = Math.min(state.currentStep || 1, steps.length);
  const currentStepId = steps[currentStep - 1];
  // Survey questions get their own "Question 1 of 2" counter, so the setup
  // progress bar still reads 1..N over the setup steps only.
  const surveyIndex = SURVEY_STEPS.indexOf(currentStepId);
  const isSurvey = surveyIndex >= 0;
  const isPaywall = currentStepId === PAYWALL_STEP;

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

  // Records the skip AND advances in a single write. Two sequential
  // updateState calls would both build from the `state` captured at this
  // render, so the second (currentStep) would overwrite the first (meta),
  // silently dropping skipped:true. Matches handleShopifySkip, which also
  // writes its flag and its step together.
  const handleMetaSkip = async () => {
    directionRef.current = "forward";
    await updateState({
      meta: { connected: false, adAccountId: null, pixelStatus: null, skipped: true },
      currentStep: currentStep + 1,
    });
  };

  const handleProductsContinue = async (selectedProductIds) => {
    localSelectedProductsRef.current = selectedProductIds;
    await updateState({ selectedProductIds });
    await goToNext();
  };

  // "Looks good!" on the brand review no longer finishes onboarding — it hands
  // off to the survey questions.
  const handleBusinessConfirmed = async () => {
    directionRef.current = "forward";
    await updateState({ businessConfirmed: true, currentStep: currentStep + 1 });
  };

  // Save one survey answer and move to the next question in a single write.
  const answerAndAdvance = async (patch) => {
    directionRef.current = "forward";
    await updateState({
      survey: { ...(state.survey || {}), ...patch },
      currentStep: currentStep + 1,
    });
  };

  const handleComplete = async () => {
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
      {/* No progress header on the paywall: it isn't setup work, and a counter
          there would move a finish line the user has already crossed. */}
      <div
        className={`absolute top-8 left-0 right-0 z-10 flex justify-center pointer-events-none ${
          isPaywall ? "hidden" : ""
        }`}
      >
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
            {isSurvey ? (
              <StepProgress currentStep={surveyIndex + 1} totalSteps={SURVEY_STEPS.length} label="Question" />
            ) : (
              <StepProgress currentStep={currentStep} totalSteps={setupSteps.length} />
            )}
          </div>
        </div>
      </div>
      {showImportBanner && (
        <div className="absolute top-20 left-0 right-0 flex justify-center z-10">
          <ImportStatusBanner status={brandImport.status} />
        </div>
      )}
      <div className={`h-full flex justify-center ${isScrollable ? "items-start pt-24 pb-8" : "items-center"}`}>
        {/* The paywall runs two plan columns, so it gets a wider column than the
            single-question steps. */}
        <div className={`w-full px-6 ${isPaywall ? "max-w-3xl" : "max-w-lg"}`}>
          <PageTransition key={currentStepId}>
            {currentStepId === "website-url" && (
              <WebsiteUrlStep
                {...stepProps}
                initialUrl={heroUrl || state.websiteUrl || websiteUrlRef.current}
                autoSubmitUrl={heroUrl}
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
                onComplete={handleBusinessConfirmed}
                onBack={goToPrev}
              />
            )}
            {currentStepId === "survey-source" && (
              <SurveyStep
                title="How did you find Blot?"
                subtitle="Three quick questions, then you're in."
                options={ACQUISITION_SOURCES}
                freeTextFor="other"
                freeTextPlaceholder="Where did you hear about us?"
                initialValue={state.survey?.acquisitionSource}
                initialFreeText={state.survey?.acquisitionSourceOther}
                onSubmit={(source, other) =>
                  answerAndAdvance({ acquisitionSource: source, acquisitionSourceOther: other })
                }
              />
            )}
            {currentStepId === "survey-manager" && (
              <SurveyStep
                title="Who runs your ads today?"
                options={ADS_MANAGED_BY}
                initialValue={state.survey?.adsManagedBy}
                onSubmit={(who) => answerAndAdvance({ adsManagedBy: who })}
              />
            )}
            {currentStepId === "survey-budget" && (
              <SurveyStep
                title="How much do you plan to spend on ads each month?"
                subtitle="This shapes the budget Blot recommends. You can change it any time."
                options={MONTHLY_AD_BUDGETS}
                initialValue={state.survey?.monthlyAdBudget}
                onSubmit={(budget) => answerAndAdvance({ monthlyAdBudget: budget })}
              />
            )}
            {currentStepId === PAYWALL_STEP && (
              // Both paths end onboarding and land on home. Subscribing just
              // pays first.
              <PaywallStep onSkip={handleComplete} onSubscribed={handleComplete} />
            )}
          </PageTransition>
        </div>
      </div>
    </div>
  );
}
