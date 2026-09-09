"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useOnboarding } from "@/hooks";
import { PageTransition } from "@/components/ui/PageTransition";
import StepProgress from "./StepProgress";
import WebsiteUrlStep from "./steps/WebsiteUrlStep";
import SelectProductsStep from "./steps/SelectProductsStep";
import ConfirmBusinessStep from "./steps/ConfirmBusinessStep";
import SurveyStep from "./steps/SurveyStep";
import NameStep from "./steps/NameStep";
import PaywallStep from "@/components/features/onboarding/PaywallStep";
import useBackgroundImport from "@/hooks/onboarding/useBackgroundImport";
import useBackgroundShopifyHydration from "@/hooks/onboarding/useBackgroundShopifyHydration";
import ImportStatusBanner from "./steps/ImportStatusBanner";
import {
  SURVEY_STEPS,
  PAYWALL_STEP,
  NAME_STEP,
  SETUP_STEPS,
  resolveStep,
} from "@/lib/onboarding/steps";
import { splitFullName } from "@/lib/onboarding/personName";
import { writeTutorialHint } from "@/lib/tutorial/tutorialHint";
import { useUser } from "@/hooks/auth/useUser";
import { ACQUISITION_SOURCES, ADS_MANAGED_BY, MONTHLY_AD_BUDGETS } from "@/lib/onboarding/surveyOptions";
import { takePendingWebsite } from "@/lib/onboarding/pendingWebsite";

/*
 * Step sequence (dynamic — see lib/onboarding/steps.js, which owns it):
 *   Claimed from /start:  your-name → paywall
 *   Direct signup:        website-url → [shopify-products] → your-name → survey ×3
 *                         → confirm → paywall
 *
 * ⚠️ THE SECOND ROW IS NOT DEAD CODE. Signup moved to the end of onboarding, so
 * most accounts arrive with the website, the survey and the business review
 * already answered at /start and skip straight to the name. But someone can
 * still reach /signup with no lead behind them — a stale link, a bookmark, or
 * the deliberate fallback in LeadFlow when the lead store is unavailable — and
 * for them these steps are the only place any of it gets asked.
 *
 * Meta is deliberately NOT connected here. It used to sit between the website
 * and the brand review, and it was where signups died — a Facebook OAuth
 * demanded before the user had seen Blot do anything at all. Connecting now
 * happens after onboarding, from the home Getting Started checklist or
 * Settings → Integrations. Both read the real connection state from
 * user_integrations, never from onboarding_state, so nothing downstream cared
 * that this step existed.
 *
 * The survey sits between the website and the brand review to pay for the
 * wait. Scraping a site and analysing the brand takes ~30 seconds, and the
 * user used to spend it watching a skeleton; now they spend it answering three
 * questions that were going to be asked anyway, and the review is ready by the
 * time they arrive. It also means the answers are captured before the biggest
 * remaining drop-off point rather than after it.
 *
 * The questions count separately from the setup steps ("Question 1 of 3") so
 * the finish line the user was promised doesn't quietly move.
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
  const { userName } = useUser();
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

  const { steps, currentStep, currentStepId } = resolveStep(state);
  const setupSteps = steps.filter((id) => SETUP_STEPS.has(id));
  /**
   * ⚠️ COUNTED OUT OF THE QUESTIONS THIS USER IS ACTUALLY ASKED, not out of all
   * three. An account claimed from /start has already answered some or all of
   * the survey, so buildSteps drops those individually — and counting against
   * the full list would show someone "Question 3 of 3" as the first thing they
   * see, having never been shown 1 or 2.
   */
  const surveySteps = steps.filter((id) => SURVEY_STEPS.includes(id));
  const surveyIndex = surveySteps.indexOf(currentStepId);
  const setupIndex = setupSteps.indexOf(currentStepId);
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
    /**
     * ⚠️ IMAGES ARE KEPT AGAIN — 2026-09-09, owner's call. `skip_images: true` was set
     * on both branches when classification stopped being SURFACED in onboarding, and
     * the reasoning was sound at the time: nothing rendered the result, so paying for a
     * vision call bought nothing. What it actually did was throw away every picture the
     * crawl had already fetched, leaving an owner with an empty creative library on day
     * one — and every ad Blot then made had to invent its imagery.
     *
     * The import saves the top ten to the asset library itself now, so the vision call
     * has somewhere to land. It costs a few seconds and some tokens against a crawl we
     * have already paid for. Logo extraction is separate and always ran.
     */
    brandImport.startImport(websiteUrl || `https://${shopDomain}`);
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

  // Save the name and move on in one write, same as a survey answer.
  const answerName = async (name) => {
    directionRef.current = "forward";
    await updateState({ name, currentStep: currentStep + 1 });
  };

  const handleComplete = async () => {
    await completeOnboarding();
    try { sessionStorage.removeItem("blot:pendingConvId"); } catch {}
    /**
     * ⚠️ NOTHING IS PREFETCHED OR STASHED HERE ANY MORE. This used to warm the
     * Getting Started checklist and set a `blot:welcomeFlow` session key so the
     * welcome overlay would raise itself on /home. Both are gone: the welcome
     * tutorial is enrolled server-side by /api/onboarding/complete, which
     * completeOnboarding above has just called, so /home reads it from the
     * database on arrival. A session key could not have survived a different
     * browser anyway, which is the bug that shape kept producing.
     *
     * ⚠️ THE ONE EXCEPTION IS A PAINT HINT, AND IT IS NOT THAT SHAPE. completeOnboarding
     * has just enrolled the tutorial server-side, so this browser knows something
     * /home would otherwise take a fetch to learn — and that fetch is exactly how
     * long the ordinary home screen used to flash before the walkthrough replaced
     * it. It decides nothing: /home still reads enrolment from the database, and a
     * browser that never got this note simply pays the flash once. See tutorialHint.
     */
    writeTutorialHint(true);
    router.replace("/home");
  };

  // Google returns one `full_name` string and no given/family fields, so the
  // split happens here. Anything the user already typed wins over it.
  const googleName = splitFullName(userName);
  const stepProps = { state, updateState };
  const importUrl = state.websiteUrl || (state.shopify?.shopDomain ? `https://${state.shopify.shopDomain}` : null);
  const isScrollable = SCROLLABLE_STEPS.has(currentStepId);
  // Shown over the survey, which is exactly the wait it's reporting on. It also
  // answers the question the reordering invites ("why is it asking me this
  // now?") and flips to "complete" so the next step doesn't arrive unannounced.
  const showImportBanner = isSurvey && brandImport.status !== "idle";
  const contentAlign = !isScrollable
    ? "items-center"
    : showImportBanner
      ? "items-start pt-32 pb-8"
      : "items-start pt-24 pb-8";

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
              className="absolute left-6 text-sm text-slate hover:text-ink transition-colors pointer-events-auto"
              aria-label="Back"
            >
              &larr; Back
            </button>
          )}
          <div className="pointer-events-auto">
            {isSurvey ? (
              <StepProgress currentStep={surveyIndex + 1} totalSteps={surveySteps.length} label="Question" />
            ) : setupIndex >= 0 ? (
              <StepProgress currentStep={setupIndex + 1} totalSteps={setupSteps.length} />
            ) : null}
          </div>
        </div>
      </div>
      {showImportBanner && (
        <div className="absolute top-20 left-0 right-0 flex justify-center z-10">
          <ImportStatusBanner status={brandImport.status} />
        </div>
      )}
      <div className={`h-full flex justify-center ${contentAlign}`}>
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
            {currentStepId === NAME_STEP && (
              <NameStep
                initialFirst={state.name?.first ?? googleName.first}
                initialLast={state.name?.last ?? googleName.last}
                onSubmit={answerName}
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
                subtitle={
                  brandImport.status === "idle"
                    ? "Three quick questions to set Blot up."
                    : "Three quick questions while Blot reads your site."
                }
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
