"use client";

import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import IntakeQuestionCard from "./IntakeQuestionCard";
import IntakeProductPickerCard from "./IntakeProductPickerCard";
import IntakeProductBlockedCard from "./IntakeProductBlockedCard";
import IntakeIndustryProductConflictCard from "./IntakeIndustryProductConflictCard";
import IntakeBrandEconomicsCard from "./IntakeBrandEconomicsCard";
import IntakeConfirmCard from "./IntakeConfirmCard";
import IntakeObjectiveCard from "./IntakeObjectiveCard";
import IntakeMetaPixelCard from "./IntakeMetaPixelCard";
import IntakeGeoCard from "./IntakeGeoCard";
import IntakeCustomerListCard from "./IntakeCustomerListCard";
import IntakeSubNicheCard from "./IntakeSubNicheCard";
import BudgetImpactSimulator from "./BudgetImpactSimulator";
import IntakeDraftingState from "./IntakeDraftingState";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import { recommendGoalOptions } from "@/playbooks/goalRecommendationPlaybook";
import { useBrandKit } from "@/hooks";
import { useIntegrations } from "@/hooks/integrations/useIntegrations";
import { useMetaPixels } from "@/hooks/integrations/useMetaPixels";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import { useCalibratedMetrics } from "@/hooks/plan";
import { V5_ELIGIBLE_PRODUCT_TYPES, normalizeProductType, detectIndustryProductConflict, deriveBusinessModelFromProductType } from "@/constants/productTypes";
import { inferBusinessModel } from "@/playbooks/businessModelMap";

const CANCEL_THRESHOLD = 0;

// product_pick is a merged step: pick one product AND enter the ad
// destination URL (inline below the selected row). sub_niche follows
// because it's a product-level compliance characterization, conditionally
// included only when the industry has a subNiche definition (Finance, Legal,
// Mobile Apps). `pixel` sits right after `objective` — picking a pixel (or
// explicitly skipping to link-click) BEFORE product/budget math means the
// plan that generates reflects the user's actual optimization path. Only
// renders for Sales today (Leads + App are `coming_soon`; see
// IntakeObjectiveCard).
const ALL_STEPS = ["objective", "pixel", "product_pick", "industry_product_conflict", "sub_niche", "brand_economics", "budget", "geo", "customer_list", "confirm"];

const STEP_TIPS = {
  objective: "Blot already has a recommendation based on your business — change it if something else fits better.",
  pixel: "Pixels track events such as purchases, add to carts, and link clicks.",
  product_pick: "Pick one product and paste the link your ad should send people to.",
  sub_niche: "Meta requires specific category declarations for regulated products — this keeps your ads delivering.",
  geo: "Blot targets the US by default. You can narrow to specific states if your product is regional.",
  customer_list: "Pick a customer audience so Meta can target buyers like them and skip past purchasers.",
  budget: "Blot picks your budget, or set your own.",
  brand_economics: "Blot uses these to check whether your ad spend can stay profitable. Real numbers beat guesses.",
};

/** Derive active steps for this user.
 *  - sub_niche is dropped unless the user's industry has a subNiche definition
 *    (Finance, Legal, Mobile Apps).
 *  - brand_economics is dropped only when business_economics ALREADY has BOTH
 *    AOV (aov_cents_override → aov_cents_computed → aov_cents cascade) AND
 *    profit_margin_percent at the start of this intake, AND the user hasn't
 *    visited the step yet. If the user visited the step (entered values +
 *    saved as default mid-intake, which writes to business_economics), keep
 *    it visible so they can navigate back to edit. The plan generator falls
 *    back to business_economics values automatically when the answer is
 *    absent (bulkIntakeController + prefillPlanFields).
 *
 * @param {Object} business - merged business object from useBrandKit().business
 *   (includes business_economics fields: aov_cents_*, profit_margin_percent)
 */
function getSteps(industryLabel, business, answers = {}) {
  const industry = getIndustryByLabel(industryLabel);
  let steps = industry?.subNiche ? ALL_STEPS : ALL_STEPS.filter((s) => s !== "sub_niche");

  const knownAovCents = business?.aov_cents_override ?? business?.aov_cents_computed ?? business?.aov_cents ?? null;
  const knownMargin = business?.profit_margin_percent ?? null;
  const userAlreadyAnswered = !!answers.brand_economics;
  if (knownAovCents > 0 && knownMargin > 0 && !userAlreadyAnswered) {
    steps = steps.filter((s) => s !== "brand_economics");
  }

  // industry_product_conflict only renders when:
  //   - a product is picked AND its product_type is set AND
  //   - the type doesn't match what the industry would expect AND
  //   - the user hasn't already acknowledged via business_model_override
  // When any of those is false, drop the step so the user never sees it.
  const pickedType = answers.product_pick?.product_type || null;
  const businessModel = inferBusinessModel(business || (industryLabel ? { industry: industryLabel } : null));
  const conflict = detectIndustryProductConflict({ businessModel, productType: pickedType });
  const acknowledged = !!answers.business_model_override;
  if (!conflict || acknowledged) {
    steps = steps.filter((s) => s !== "industry_product_conflict");
  }

  return steps;
}

/**
 * Main intake wizard — renders one question card at a time with slide transitions.
 * Product Pick → Product Details → Budget → Review & Confirm.
 */
export default function IntakeQuestionBlock({
  conversationId,
  intakeData,
  onSubmit,
  onCancel,
  onChatAbout,
  onUploadFile,
  onProgressChange,
  disabled,
  initialAnswers,
  initialStep,
  suggestedAnswers,
  chatImages,
  drafting,
}) {
  // Prefer the LIVE brand kit industry over the snapshotted intakeData value.
  // Reason: if the user opens BrandKitPanel mid-intake and saves a new industry,
  // the steps list needs to recompute — the sub-niche step should appear
  // (Legal / Finance / Mobile Apps / Automotive / Real Estate / Nonprofit) or
  // disappear depending on the new pick. intakeData is snapshotted at the
  // time the intake message was created, so reading it alone means the user
  // would have to restart intake to see the right questions — bad UX.
  const { business: liveBusiness } = useBrandKit();
  const industryLabel = liveBusiness?.industry || intakeData?.industryCategory || null;

  // Eagerly warm the Meta pixel cache when intake mounts. Conditional on an
  // active Meta integration with an ad account selected — otherwise the hook
  // is a no-op. SWR's dedup means IntakeMetaPixelCard reads the same cache
  // entry without re-fetching when the user reaches the pixel step. Cache
  // persists across step navigation (forward + back) for the session.
  const { integrations } = useIntegrations();
  const metaIntegrationReady = !!integrations?.find(
    (i) => i.platform === "meta" && i.is_active && i.ad_account_id,
  );
  useMetaPixels(metaIntegrationReady);
  // Same pattern for customer lists — warm the cache so the audience step
  // (and the AudiencesSection in settings) read instantly. The list is
  // small and rarely changes, so this is a cheap eager fetch.
  useCustomerLists(true);
  // Warm the calibrated-metrics cache (auto-pulled past Meta campaigns) so
  // the budget step's CPA recommendation reflects the user's account
  // history, not just industry medians. Same cache slot the bulk intake
  // controller writes — warming it here means submission is a cache hit.
  // Conditional on Meta being ready; otherwise the endpoint returns
  // source: "no_meta" instantly and the simulator falls back to industry.
  const intakeObjective = intakeData?.objective || "OUTCOME_SALES";
  useCalibratedMetrics({
    conversationId: metaIntegrationReady ? conversationId : null,
    objective: metaIntegrationReady ? intakeObjective : null,
  });

  // Live-derive the recommended objective from the current brand kit so the
  // "Blot recommends" accent tracks industry changes made in BrandKitPanel
  // mid-intake. Falls back to the server-computed value from intakeData when
  // the brand kit hasn't loaded yet (avoids a flash of the wrong pick on
  // first render). Server and client call the same pure playbook, so the
  // two can't drift.
  const recommendedObjective = useMemo(() => {
    if (!liveBusiness?.industry) {
      return intakeData?.recommendations?.suggestedObjective || "OUTCOME_SALES";
    }
    const kitShape = {
      industry: liveBusiness.industry,
      website_url: liveBusiness.source_url,
    };
    return recommendGoalOptions(kitShape).topPicks[0]?.objectiveKey || "OUTCOME_SALES";
  }, [liveBusiness?.industry, liveBusiness?.source_url, intakeData?.recommendations?.suggestedObjective]);

  const cleanInitial = initialAnswers
    ? (() => { const { additional_notes, ...rest } = initialAnswers; return rest; })()
    : {};
  const hasInitial = Object.keys(cleanInitial).length > 0;
  const startingAnswers = hasInitial ? cleanInitial : (suggestedAnswers || {});

  const [answers, setAnswers] = useState(startingAnswers);

  // brand_economics is conditionally skipped when business_economics ALREADY
  // has both AOV (override → computed → cents cascade) and profit_margin_percent,
  // AND the user hasn't visited the step in this session. Once they've answered
  // (`answers.brand_economics` set), we keep the step around so they can edit
  // even if their save-as-default hydrated business_economics mid-flow.
  const knownAovCents = liveBusiness?.aov_cents_override ?? liveBusiness?.aov_cents_computed ?? liveBusiness?.aov_cents ?? null;
  const knownMargin = liveBusiness?.profit_margin_percent ?? null;
  const hasAnsweredBrandEconomics = !!answers.brand_economics;
  const pickedProductType = answers.product_pick?.product_type || null;
  const hasAcknowledgedConflict = !!answers.business_model_override;
  const steps = useMemo(
    () => getSteps(industryLabel, liveBusiness, answers),
    [industryLabel, knownAovCents, knownMargin, hasAnsweredBrandEconomics, pickedProductType, hasAcknowledgedConflict], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const [currentStep, setCurrentStep] = useState(
    initialStep != null ? initialStep : hasInitial ? steps.length - 1 : 0
  );
  const [drafts, setDrafts] = useState({});
  const [direction, setDirection] = useState(1);

  // Scroll-on-step-change: each step's content has a different natural height,
  // so when the user advances, the block grows or shrinks inside the chat
  // stream. Without this, short→tall transitions push the Continue button
  // below the fold. On every step change we scroll the block's top into the
  // scroll container so the full question is visible from the top.
  const blockRef = useRef(null);
  const hasScrolledOnceRef = useRef(false);

  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [editingFromConfirm, setEditingFromConfirm] = useState(false);

  useEffect(() => {
    onProgressChange?.(currentStep, answers);
  }, [currentStep, answers]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep currentStep aligned to the same stepKey when `steps` changes shape.
  // When industry changes mid-intake via BrandKitPanel, sub_niche appears or
  // disappears, which shifts every later step's index. Without this, a user
  // on the next step would suddenly land on a different one — confusing.
  // We track the stepKey they're viewing and re-find its index in the new array.
  //
  // Caveat: we MUST distinguish "shape changed while user sat still" from
  // "user navigated AND shape changed in the same render." The latter happens
  // when an answer triggers a new conditional step (e.g. picking a product
  // type that triggers industry_product_conflict). In that case the user
  // explicitly advanced to currentStep — realigning by the prev stepKey would
  // skip them past the freshly-inserted step. Track prev currentStep so we
  // can tell which case fired.
  const prevStepsRef = useRef(steps);
  const prevStepIdxRef = useRef(currentStep);
  useEffect(() => {
    const prev = prevStepsRef.current;
    const prevStepIdx = prevStepIdxRef.current;

    // Shape unchanged — just track the new index.
    if (prev === steps) {
      prevStepIdxRef.current = currentStep;
      return;
    }

    // Shape changed AND user navigated in the same render: honor the
    // navigation, currentStep already points at where the user wants to be in
    // the new array. Don't realign by stepKey or we'd jump past inserted steps.
    if (prevStepIdx !== currentStep) {
      prevStepsRef.current = steps;
      prevStepIdxRef.current = currentStep;
      return;
    }

    // Shape changed while user sat still (industry change mid-intake): realign
    // by stepKey so they don't get yanked to a different step.
    const prevKey = prev[prevStepIdx];
    prevStepsRef.current = steps;
    if (!prevKey) {
      prevStepIdxRef.current = currentStep;
      return;
    }
    const newIdx = steps.indexOf(prevKey);
    if (newIdx >= 0 && newIdx !== currentStep) {
      setCurrentStep(newIdx);
      prevStepIdxRef.current = newIdx;
    } else if (newIdx < 0) {
      // Current step was removed (e.g. user was on sub_niche, industry changed
      // to a non-regulated one). Clamp to a valid index — the step at the same
      // position in the new array, which is the logical next step.
      const clamped = Math.min(currentStep, steps.length - 1);
      setCurrentStep(clamped);
      prevStepIdxRef.current = clamped;
    } else {
      prevStepIdxRef.current = currentStep;
    }
  }, [steps, currentStep]);

  // Clear stale sub_niche in two cases:
  //   1. New industry has no sub-niche at all (step removed) — stored answer
  //      would silently leak into plan_data at submit and show a ghost row
  //      on the confirm card.
  //   2. New industry DOES have sub-niche, but the stored id isn't one of the
  //      new industry's options (e.g. user switched Finance → Legal: the
  //      "credit_products" id isn't in Legal's options). Without clearing,
  //      the user's original compliance intent gets silently dropped by
  //      resolveMetaSpecialCategories at push time — better to force a
  //      fresh answer against the new industry's actual options.
  useEffect(() => {
    if (!answers.sub_niche) return;
    const needsClear = (() => {
      if (!steps.includes("sub_niche")) return true;
      const industry = getIndustryByLabel(industryLabel);
      const validIds = industry?.subNiche?.options?.map((o) => o.id) || [];
      return !validIds.includes(answers.sub_niche.id);
    })();
    if (needsClear) {
      setAnswers((a) => {
        const n = { ...a };
        delete n.sub_niche;
        return n;
      });
    }
  }, [steps, industryLabel, answers.sub_niche]);

  // Keep the full intake block in view after a step change. Delay so the
  // slide transition (200ms) settles and the final step height is known
  // before we scroll. Skip the very first render so we don't yank the chat
  // view on mount — the chat history's own auto-scroll handles that.
  useEffect(() => {
    if (!hasScrolledOnceRef.current) {
      hasScrolledOnceRef.current = true;
      return;
    }
    const timer = setTimeout(() => {
      blockRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 260);
    return () => clearTimeout(timer);
  }, [currentStep]);

  const stepKey = steps[currentStep];
  const isConfirmStep = stepKey === "confirm";
  const questionData = intakeData?.[stepKey];

  const goToConfirm = useCallback(() => {
    setDirection(1);
    setCurrentStep(steps.length - 1);
    setEditingFromConfirm(false);
  }, [steps.length]);

  const advance = useCallback(() => {
    if (editingFromConfirm) { goToConfirm(); return; }
    setDirection(1);
    setCurrentStep((s) => Math.min(s + 1, steps.length - 1));
  }, [editingFromConfirm, goToConfirm, steps.length]);

  const goBack = useCallback((toStep, fromEdit = false) => {
    const idx = typeof toStep === "string" ? steps.indexOf(toStep) : toStep;
    if (idx >= 0 && idx < steps.length) {
      if (!fromEdit) setEditingFromConfirm(false);
      setDirection(-1);
      setCurrentStep(idx);
    }
  }, [steps]);

  const handleChatAbout = useCallback((key) => {
    onChatAbout?.(key, currentStep, answers, intakeData?.[key]);
  }, [onChatAbout, currentStep, answers, intakeData]);

  const handleSelect = useCallback(
    (key, value) => {
      setAnswers((prev) => {
        const next = { ...prev, [key]: value };
        // The merged product step emits both `product_pick` (selected product
        // metadata) and `product_details` (URL destination shape consumed by
        // the plan generator). Fan out from the bundled `productDetails`
        // field on the product_pick answer so downstream code reading
        // answers.product_details keeps working unchanged.
        if (key === "product_pick" && value?.productDetails) {
          next.product_details = value.productDetails;
        }
        return next;
      });
      // Block forward navigation when the picked product's type isn't yet
      // supported by plan generation. Stays on the product_pick step; the
      // render path swaps the picker for the blocked / coming-soon card.
      if (key === "product_pick" && value?.product_type && !V5_ELIGIBLE_PRODUCT_TYPES.has(value.product_type)) {
        return;
      }
      advance();
    },
    [advance]
  );

  const handleResetProductPick = useCallback(() => {
    setAnswers((prev) => {
      const next = { ...prev };
      delete next.product_pick;
      delete next.product_details;
      return next;
    });
  }, []);

  const handleSkip = useCallback(
    (key) => {
      setAnswers((prev) => ({ ...prev, [key]: { label: "Skipped", skipped: true } }));
      advance();
    },
    [advance]
  );

  const handleSubmit = useCallback((confirmData) => {
    const finalAnswers = { ...answers };
    if (confirmData?.objective) finalAnswers.objective = confirmData.objective;
    if (confirmData?.optimizationEvent) finalAnswers.optimizationEvent = confirmData.optimizationEvent;
    onSubmit?.(finalAnswers);
  }, [answers, onSubmit]);

  const handleCancel = useCallback(() => {
    const answeredCount = Object.keys(answers).length;
    if (answeredCount >= CANCEL_THRESHOLD) {
      setShowCancelConfirm(true);
    } else {
      onCancel?.();
    }
  }, [answers, onCancel]);

  const handleEditStep = useCallback(
    (key) => {
      setEditingFromConfirm(true);
      goBack(key, true);
    },
    [goBack]
  );

  if (!intakeData) return null;

  // Effective objective: user's explicit pick (step 1) overrides Blot's brand-kit-based
  // recommendation. Downstream steps (historical filter, budget CPA math, confirm)
  // all read this same value so everything stays consistent with the user's choice.
  const effectiveObjective = answers.objective?.id || recommendedObjective;

  const STEP_QUESTIONS = {
    objective: "What's the goal of this campaign?",
    pixel: "Select a pixel",
    product_pick: "Pick a product and add the link",
    industry_product_conflict: "Quick check",
    sub_niche: "Compliance check",
    budget: "Schedule & budget",
    brand_economics: "Confirm your unit economics",
    geo: "Where do you want to run ads?",
    customer_list: "Pick a customer audience",
  };
  const currentQuestion = STEP_QUESTIONS[stepKey] || questionData?.question || "";
  const stepNumber = currentStep + 1;
  const totalSteps = steps.length - 1;

  if (drafting) {
    return (
      <div className="mt-3 rounded-xl border border-slate/20 overflow-hidden bg-paper">
        <AnimatePresence mode="wait">
          <motion.div
            key="drafting"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3 }}
          >
            <IntakeDraftingState />
          </motion.div>
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div ref={blockRef} className="mt-3 rounded-xl border border-plum/25 overflow-hidden bg-plum/5 shadow-sm">
      {/* Header */}
      <div className="flex items-start justify-between px-4 py-3 border-b border-plum/15">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            {!isConfirmStep && (
              <span className="text-[11px] text-slate/50">
                {stepNumber} of {totalSteps}
              </span>
            )}
            <span className="text-[14px] font-semibold text-ink">
              {isConfirmStep ? "Review your answers" : currentQuestion}
            </span>
          </div>
          {!isConfirmStep && STEP_TIPS[stepKey] && (
            <span className="text-[12px] leading-snug text-ink/60">
              {STEP_TIPS[stepKey]}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleCancel}
          disabled={disabled}
          className={`p-1 rounded-md transition-colors ${disabled ? "opacity-40 cursor-not-allowed" : "hover:bg-slate/10"}`}
          aria-label="Cancel intake"
        >
          <XMarkIcon className="w-4 h-4 text-slate/50" />
        </button>
      </div>

      {/* Cancel confirmation */}
      {showCancelConfirm && (
        <div className="flex items-center justify-between px-4 py-2.5 bg-plum/5 border-b border-plum/15">
          <span className="text-[13px] text-ink/70">Cancel campaign setup?</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setShowCancelConfirm(false)}
              className="text-[12px] text-plum hover:text-plum/80 px-2 py-0.5 transition-colors">
              Keep going
            </button>
            <button type="button" onClick={onCancel}
              className="text-[12px] text-ink/40 hover:text-ink/60 font-medium px-2 py-0.5 transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Content with slide transition */}
      <div className="px-4 py-3 relative overflow-visible">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={stepKey}
            initial={{ x: direction * 60, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: direction * -60, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
          >
            {isConfirmStep ? (
              <IntakeConfirmCard
                answers={answers}
                onSubmit={handleSubmit}
                onEditStep={handleEditStep}
                onChatAbout={() => handleChatAbout("confirm")}
                disabled={disabled}
                onPrev={() => goBack(currentStep - 1)}
                suggestedObjective={effectiveObjective}
                industryCategory={industryLabel}
                discoverySummary={suggestedAnswers?._discoverySummary}
              />
            ) : stepKey === "objective" ? (
              <IntakeObjectiveCard
                recommendedObjective={recommendedObjective}
                previousData={answers.objective}
                onSelect={(val) => handleSelect("objective", val)}
                onChatAbout={() => handleChatAbout("objective")}
                onPrev={currentStep > 0 ? () => goBack(currentStep - 1) : undefined}
                disabled={disabled}
              />
            ) : stepKey === "pixel" ? (
              <IntakeMetaPixelCard
                previousData={answers.pixel}
                onSelect={(val) => handleSelect("pixel", val)}
                onSkip={() => handleSkip("pixel")}
                onPrev={() => goBack(currentStep - 1)}
                onChatAbout={() => handleChatAbout("pixel")}
                disabled={disabled}
              />
            ) : stepKey === "product_pick" ? (
              answers.product_pick?.product_type && !V5_ELIGIBLE_PRODUCT_TYPES.has(answers.product_pick.product_type) ? (
                <IntakeProductBlockedCard
                  productType={answers.product_pick.product_type}
                  productName={answers.product_pick.name}
                  onResetPick={handleResetProductPick}
                  onPrev={currentStep > 0 ? () => goBack(currentStep - 1) : undefined}
                  disabled={disabled}
                />
              ) : (
                <IntakeProductPickerCard
                  onSelect={(val) => handleSelect("product_pick", val)}
                  onChatAbout={() => handleChatAbout("product_pick")}
                  disabled={disabled}
                  onPrev={currentStep > 0 ? () => goBack(currentStep - 1) : undefined}
                  mentionedProductId={suggestedAnswers?._productHint}
                  selectedProductId={answers.product_pick?.id}
                  previousUrl={answers.product_details?.products?.[0]?.url || null}
                />
              )
            ) : stepKey === "industry_product_conflict" ? (
              <IntakeIndustryProductConflictCard
                conflict={detectIndustryProductConflict({
                  businessModel: inferBusinessModel(liveBusiness || (industryLabel ? { industry: industryLabel } : null)),
                  productType: answers.product_pick?.product_type,
                })}
                industryLabel={industryLabel}
                productName={answers.product_pick?.name}
                onAcknowledge={() => {
                  const override = deriveBusinessModelFromProductType(answers.product_pick?.product_type);
                  setAnswers((prev) => ({ ...prev, business_model_override: override }));
                  advance();
                }}
                onChangeProductType={() => goBack("product_pick")}
                onPrev={() => goBack(currentStep - 1)}
                disabled={disabled}
              />
            ) : stepKey === "brand_economics" ? (
              <IntakeBrandEconomicsCard
                previousData={answers.brand_economics}
                onSelect={(val) => handleSelect("brand_economics", val)}
                onChatAbout={() => handleChatAbout("brand_economics")}
                onPrev={() => goBack(currentStep - 1)}
                disabled={disabled}
              />
            ) : stepKey === "sub_niche" ? (
              <IntakeSubNicheCard
                industryLabel={industryLabel}
                previousData={answers.sub_niche}
                onSelect={(val) => handleSelect("sub_niche", val)}
                onChatAbout={() => handleChatAbout("sub_niche")}
                onPrev={() => goBack(currentStep - 1)}
                disabled={disabled}
              />
            ) : stepKey === "geo" ? (
              <IntakeGeoCard
                previousData={answers.geo}
                onSelect={(val) => handleSelect("geo", val)}
                onPrev={() => goBack(currentStep - 1)}
                onChatAbout={() => handleChatAbout("geo")}
                disabled={disabled}
              />
            ) : stepKey === "customer_list" ? (
              <IntakeCustomerListCard
                previousData={answers.customer_list}
                geo={answers.geo}
                onSelect={(val) => handleSelect("customer_list", val)}
                onSkip={() => handleSkip("customer_list")}
                onPrev={() => goBack(currentStep - 1)}
                onChatAbout={() => handleChatAbout("customer_list")}
                disabled={disabled}
              />
            ) : stepKey === "budget" ? (
              <BudgetImpactSimulator
                conversationId={conversationId}
                product={{
                  ...answers.product_pick,
                  // brand_economics now precedes budget in the step order, so the
                  // user's confirmed AOV/margin (when they answered the step) is
                  // the source of truth for the slider's profitability signal.
                  // Cascade matches prefillPlanFields.js: intake brand_economics
                  // → brandKit → null. Without this, intake's projection used
                  // brand-kit defaults while plan-gen used the user-confirmed
                  // intake values, causing post-submission CPA drift.
                  marginPercent: answers.brand_economics?.margin_percent ?? liveBusiness?.profit_margin_percent ?? null,
                  priceCents: answers.brand_economics?.aov_cents ?? liveBusiness?.aov_cents ?? null,
                }}
                objectiveKey={effectiveObjective}
                industryCategory={industryLabel}
                extractedBudget={answers.budget || suggestedAnswers?.budget || null}
                onSelect={(val) => handleSelect("budget", val)}
                onChatAbout={handleChatAbout}
                onPrev={() => goBack(currentStep - 1)}
                disabled={disabled}
              />
            ) : (
              <IntakeQuestionCard
                question={currentQuestion}
                options={questionData?.options || []}
                selected={answers[stepKey]}
                onSelect={(val) => handleSelect(stepKey, val)}
                onChatAbout={() => handleChatAbout(stepKey)}
                onSkip={() => handleSkip(stepKey)}
                skippable={false}
                disabled={disabled}
                onNext={currentStep < steps.length - 2 ? advance : undefined}
                onPrev={currentStep > 0 ? () => goBack(currentStep - 1) : undefined}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

    </div>
  );
}
