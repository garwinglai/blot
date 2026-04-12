"use client";

import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import IntakeQuestionCard from "./IntakeQuestionCard";
import IntakeProductPickerCard from "./IntakeProductPickerCard";
import IntakeMarginCard from "./IntakeMarginCard";
import IntakeConfirmCard from "./IntakeConfirmCard";
import IntakeHistoricalDataCard from "./IntakeHistoricalDataCard";
import IntakeGeoCard from "./IntakeGeoCard";
import IntakeCustomerListCard from "./IntakeCustomerListCard";
import BudgetImpactSimulator from "./BudgetImpactSimulator";
import IntakeDraftingState from "./IntakeDraftingState";

const CANCEL_THRESHOLD = 0;

const ALL_STEPS = ["product_pick", "product_details", "historical_data", "geo", "customer_list", "budget", "confirm"];

const STEP_TIPS = {
  product_pick: "Pick the product you want to advertise. One product per campaign for cleaner data.",
  product_details: "Blot uses this to figure out how much you can spend per sale and stay profitable.",
  historical_data: "Past ad performance helps Blot set smarter budgets and goals.",
  geo: "Blot targets the US by default. You can narrow to specific states if your product is regional.",
  customer_list: "Upload a customer list so Blot can find people like your best buyers on Meta.",
  budget: "More budget = more data for Meta. The faster Meta learns who buys, the cheaper your ads get.",
};

/** Derive active steps — all steps are always active in the new flow. */
function getSteps() {
  return ALL_STEPS;
}

/**
 * Main intake wizard — renders one question card at a time with slide transitions.
 * Product Pick → Product Details → Budget → Review & Confirm.
 */
export default function IntakeQuestionBlock({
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
  const steps = useMemo(() => getSteps(), []);

  const cleanInitial = initialAnswers
    ? (() => { const { additional_notes, ...rest } = initialAnswers; return rest; })()
    : {};
  const hasInitial = Object.keys(cleanInitial).length > 0;
  const startingAnswers = hasInitial ? cleanInitial : (suggestedAnswers || {});

  const [currentStep, setCurrentStep] = useState(
    initialStep != null ? initialStep : hasInitial ? steps.length - 1 : 0
  );
  const [answers, setAnswers] = useState(startingAnswers);
  const [drafts, setDrafts] = useState({});
  const [direction, setDirection] = useState(1);

  // Prefetch campaign data on mount so step 3 doesn't need to load
  const [campaignFetch, setCampaignFetch] = useState({ phase: "loading", campaigns: null });
  const hasFetched = useRef(false);

  const fetchCampaigns = useCallback(async () => {
    setCampaignFetch({ phase: "loading", campaigns: null });
    try {
      const res = await fetch("/api/ads/meta/campaigns?datePreset=maximum");
      if (!res.ok) { setCampaignFetch({ phase: "no_integration", campaigns: null }); return; }
      const data = await res.json();
      const withSpend = (data.campaigns || []).filter((c) => c.insights?.spend > 0);
      if (!withSpend.length) { setCampaignFetch({ phase: "no_campaigns", campaigns: [] }); return; }
      setCampaignFetch({ phase: "select", campaigns: withSpend });
    } catch {
      setCampaignFetch({ phase: "no_integration", campaigns: null });
    }
  }, []);

  useEffect(() => {
    if (!hasFetched.current) {
      hasFetched.current = true;
      fetchCampaigns();
    }
  }, [fetchCampaigns]);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [editingFromConfirm, setEditingFromConfirm] = useState(false);

  useEffect(() => {
    onProgressChange?.(currentStep, answers);
  }, [currentStep, answers]); // eslint-disable-line react-hooks/exhaustive-deps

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
        // When a different product is selected, clear dependent steps so they re-initialize
        if (key === "product_pick") {
          const prevId = prev.product_pick?.id;
          const newId = value?.id;
          const sameProduct = prevId && newId && prevId === newId;
          if (!sameProduct) {
            delete next.product_details;
            delete next.historical_data;
            setDrafts((d) => { const n = { ...d }; delete n.product_details; return n; });
          }
        }
        return next;
      });
      advance();
    },
    [advance]
  );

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

  const STEP_QUESTIONS = {
    product_pick: "Which product do you want to advertise?",
    product_details: "Product price & margin",
    historical_data: "Do you have past ad data for this product?",
    geo: "Where do you want to run ads?",
    customer_list: "Do you have an existing customer list?",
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
    <div className="mt-3 rounded-xl border border-slate/20 overflow-hidden bg-paper">
      {/* Header */}
      <div className="flex items-start justify-between px-4 py-3 border-b border-slate/10">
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
                suggestedObjective={intakeData?.recommendations?.suggestedObjective || "OUTCOME_SALES"}
                industryCategory={intakeData?.industryCategory}
                discoverySummary={suggestedAnswers?._discoverySummary}
              />
            ) : stepKey === "product_pick" ? (
              <IntakeProductPickerCard
                onSelect={(val) => handleSelect("product_pick", val)}
                onChatAbout={() => handleChatAbout("product_pick")}
                disabled={disabled}
                onPrev={currentStep > 0 ? () => goBack(currentStep - 1) : undefined}
                mentionedProductId={suggestedAnswers?._productHint}
                selectedProductId={answers.product_pick?.id}
              />
            ) : stepKey === "product_details" ? (
              <IntakeMarginCard
                key={`margin-${answers.product_pick?.id || ""}-${answers.product_pick?.name || ""}`}
                products={answers.product_pick ? [answers.product_pick] : []}
                previousData={answers.product_details}
                draft={drafts.product_details}
                onSelect={(val) => handleSelect("product_details", val)}
                onDraftChange={(d) => setDrafts((prev) => ({ ...prev, product_details: d }))}
                onChatAbout={() => handleChatAbout("product_details")}
                disabled={disabled}
                onPrev={() => goBack(currentStep - 1)}
              />
            ) : stepKey === "historical_data" ? (
              <IntakeHistoricalDataCard
                previousData={answers.historical_data}
                onSelect={(val) => handleSelect("historical_data", val)}
                onSkip={() => handleSkip("historical_data")}
                onPrev={() => goBack(currentStep - 1)}
                disabled={disabled}
                suggestedObjective={intakeData?.recommendations?.suggestedObjective || "OUTCOME_SALES"}
                prefetchedPhase={campaignFetch.phase}
                prefetchedCampaigns={campaignFetch.campaigns}
                onRefresh={fetchCampaigns}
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
                onSelect={(val) => handleSelect("customer_list", val)}
                onSkip={() => handleSkip("customer_list")}
                onPrev={() => goBack(currentStep - 1)}
                onChatAbout={() => handleChatAbout("customer_list")}
                disabled={disabled}
              />
            ) : stepKey === "budget" ? (
              <BudgetImpactSimulator
                product={{
                  ...answers.product_pick,
                  marginPercent: answers.product_details?.averageMargin,
                  priceCents: answers.product_details?.products?.[0]?.price_cents,
                }}
                objectiveKey={intakeData?.recommendations?.suggestedObjective || "OUTCOME_SALES"}
                industryCategory={intakeData?.industryCategory}
                extractedBudget={answers.budget || suggestedAnswers?.budget || null}
                historicalData={answers.historical_data || null}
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
