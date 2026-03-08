"use client";

import { useState, useCallback, useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import IntakeQuestionCard from "./IntakeQuestionCard";
import IntakeProductCard from "./IntakeProductCard";
import IntakeLandingPageCard from "./IntakeLandingPageCard";
import IntakeMarginCard from "./IntakeMarginCard";
import IntakeConfirmCard from "./IntakeConfirmCard";
import { parseBudgetInput } from "@/lib/ads/business/budgetComputation";

const CANCEL_THRESHOLD = 1; // Show confirm after user has answered at least 1 question

const ALL_STEPS = ["goal", "budget", "products", "landing_page", "margin", "confirm"];

const STEP_TIPS = {
  goal: "This tells Meta what to optimize for — the wrong goal means wasted spend on the wrong actions.",
  budget: "Meta needs enough budget and time to exit its learning phase. We'll calculate the sweet spot.",
  products: "Ads featuring specific products convert 2-3× better than generic brand ads.",
  landing_page: "A matching landing page can double your conversion rate vs. sending traffic to your homepage.",
  margin: "Without margin data we can't set a profitable target cost — you'd be flying blind on ROAS.",
};

/** Derive active steps from intake data — skips margin when null (e.g. nonprofits). */
function getSteps(intakeData) {
  return ALL_STEPS.filter((s) => {
    if (s === "margin" && intakeData?.margin === null) return false;
    return true;
  });
}

/**
 * Main intake wizard — renders one question card at a time with slide transitions.
 * Claude-style numbered options UI.
 */
export default function IntakeQuestionBlock({
  intakeData,
  onSubmit,
  onCancel,
  onUploadFile,
  disabled,
  initialAnswers,
}) {
  const steps = useMemo(() => getSteps(intakeData), [intakeData]);

  const cleanInitial = initialAnswers
    ? (() => { const { additional_notes, ...rest } = initialAnswers; return rest; })()
    : {};
  const hasInitial = Object.keys(cleanInitial).length > 0;
  const [currentStep, setCurrentStep] = useState(hasInitial ? steps.length - 1 : 0);
  const [answers, setAnswers] = useState(hasInitial ? cleanInitial : {});
  const [direction, setDirection] = useState(1); // 1 = forward, -1 = backward
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [editingFromConfirm, setEditingFromConfirm] = useState(false);

  const stepKey = steps[currentStep];
  const isConfirmStep = stepKey === "confirm";
  const questionData = intakeData?.[stepKey];

  // Resolve budget options based on selected goal's objective
  const getBudgetOptions = useCallback(() => {
    const goalAnswer = answers.goal;
    const objectiveKey = goalAnswer?.objectiveKey || "OUTCOME_LEADS";
    const byObjective = intakeData?.budget?.optionsByObjective || {};
    const resolved = byObjective[objectiveKey] || byObjective.OUTCOME_LEADS || [];
    return [...resolved, { id: "budget_custom", label: "Type your budget (e.g. $200/day for 14 days)", isCustomInput: true }];
  }, [answers.goal, intakeData?.budget]);

  const goToConfirm = useCallback(() => {
    setDirection(1);
    setCurrentStep(steps.length - 1);
    setEditingFromConfirm(false);
  }, [steps.length]);

  const advance = useCallback(() => {
    if (editingFromConfirm) {
      goToConfirm();
      return;
    }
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
    setAnswers((prev) => ({
      ...prev,
      [key]: { id: "chat_more", label: "Chat more about this", deferred: true },
    }));
    advance();
  }, [advance]);

  const handleResolveAnswer = useCallback((key, updatedAnswer) => {
    setAnswers((prev) => ({ ...prev, [key]: updatedAnswer }));
  }, []);

  const enrichBudgetAnswer = useCallback((value) => {
    if (!value.isCustom) return value;
    const parsed = parseBudgetInput(value.label);
    if (!parsed.valid) return value;
    const fmt = (cents) => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
    if (parsed.cadence === "daily") {
      const total = parsed.dailyCents * parsed.durationDays;
      return { ...value, dailyCents: parsed.dailyCents, durationDays: parsed.durationDays, label: `${fmt(parsed.dailyCents)}/day for ${parsed.durationDays} days (${fmt(total)} total)` };
    }
    if (parsed.cadence === "total") {
      return { ...value, dailyCents: parsed.dailyCents, durationDays: parsed.durationDays, totalCents: parsed.totalCents, label: `${fmt(parsed.totalCents)} total — ${fmt(parsed.dailyCents)}/day for ${parsed.durationDays} days` };
    }
    // ambiguous
    return { ...value, needsReview: true, ambiguousCadence: true, rawCents: parsed.rawCents, label: `${fmt(parsed.rawCents)} — clarify: per day or total?` };
  }, []);

  const handleSelect = useCallback(
    (key, value) => {
      const enriched = key === "budget" && value.isCustom ? enrichBudgetAnswer(value) : value;
      setAnswers((prev) => {
        const next = { ...prev, [key]: enriched };
        // Reconcile product-dependent answers when product selection changes
        if (key === "products") {
          const oldIds = new Set((prev.products?.selectedImages || []).map((p) => p.id));
          const newIds = new Set((value?.selectedImages || []).map((p) => p.id));
          const hasAdded = [...newIds].some((id) => !oldIds.has(id));
          const hasRemoved = [...oldIds].some((id) => !newIds.has(id));

          if (hasAdded || hasRemoved) {
            // --- Margin ---
            if (next.margin && !next.margin.deferred && !next.margin.skipped) {
              if (hasAdded) {
                // New products need data — flag for review but keep existing entries
                next.margin = { ...next.margin, needsReview: true, label: "Needs update — products changed" };
              } else {
                // Only removals — filter out removed products, no review needed
                if (next.margin.products) {
                  const kept = next.margin.products.filter((p) => newIds.has(p.id));
                  const avg = kept.length
                    ? Math.round(kept.reduce((s, r) => s + r.margin_percent, 0) / kept.length)
                    : 0;
                  next.margin = {
                    ...next.margin,
                    products: kept,
                    label: `${kept.length} product${kept.length !== 1 ? "s" : ""} — avg ${avg}% margin`,
                    averageMargin: avg,
                  };
                }
              }
            }

            // --- Landing page (per-product mode only) ---
            if (next.landing_page?.mode === "products") {
              if (hasAdded) {
                // New products need URLs — flag for review but keep existing URLs
                next.landing_page = { ...next.landing_page, needsReview: true, label: "Needs update — products changed" };
              } else {
                // Only removals — filter out removed product URLs, no review needed
                if (next.landing_page.productUrls) {
                  const kept = next.landing_page.productUrls.filter((pu) => newIds.has(pu.productId));
                  next.landing_page = {
                    ...next.landing_page,
                    productUrls: kept,
                    label: `${kept.length} product URL${kept.length !== 1 ? "s" : ""}`,
                  };
                }
              }
            }
          }
        }
        return next;
      });
      advance();
    },
    [advance, enrichBudgetAnswer]
  );

  const handleSkip = useCallback(
    (key) => {
      setAnswers((prev) => ({ ...prev, [key]: { label: "Skipped", skipped: true } }));
      advance();
    },
    [advance]
  );

  const handleSubmit = useCallback((additionalNotes) => {
    const finalAnswers = { ...answers };
    if (additionalNotes?.trim()) finalAnswers.additional_notes = additionalNotes.trim();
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

  const currentQuestion = questionData?.question || "";
  const stepNumber = currentStep + 1;
  const totalSteps = steps.length - 1; // Exclude confirm from count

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
            <span className="text-[12px] leading-snug text-slate/50 max-w-[420px]">
              {STEP_TIPS[stepKey]}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleCancel}
          className="p-1 rounded-md hover:bg-slate/10 transition-colors"
          aria-label="Cancel intake"
        >
          <XMarkIcon className="w-4 h-4 text-slate/50" />
        </button>
      </div>

      {/* Cancel confirmation */}
      {showCancelConfirm && (
        <div className="flex items-center justify-between px-4 py-2.5 bg-amber-50 border-b border-amber-200/60">
          <span className="text-[13px] text-amber-800">Discard your answers?</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCancelConfirm(false)}
              className="text-[12px] text-amber-700 hover:text-amber-900 px-2 py-0.5 transition-colors"
            >
              Keep going
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="text-[12px] text-red-600 hover:text-red-700 font-medium px-2 py-0.5 transition-colors"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Content with slide transition */}
      <div className="px-4 py-3 relative overflow-hidden">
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
                onCancel={handleCancel}
                onEditStep={handleEditStep}
                onResolveAnswer={handleResolveAnswer}
                disabled={disabled}
                onPrev={() => goBack(currentStep - 1)}
                initialNotes={initialAnswers?.additional_notes || ""}
              />
            ) : stepKey === "products" ? (
              <IntakeProductCard
                images={questionData?.images || []}
                onSelect={(val) => handleSelect("products", val)}
                onSkip={() => handleSkip("products")}
                onUploadFile={onUploadFile}
                disabled={disabled}
                onNext={advance}
                onPrev={() => goBack(currentStep - 1)}
                initialSelected={answers.products}
                budgetAnswer={answers.budget}
              />
            ) : stepKey === "landing_page" && answers.products?.selectedImages?.length > 0 ? (
              <IntakeLandingPageCard
                websiteUrl={intakeData?.landing_page?.options?.find((o) => o.id === "lp_website")?.label || null}
                products={answers.products.selectedImages}
                selected={answers.landing_page}
                onSelect={(val) => handleSelect("landing_page", val)}
                onChatAbout={() => handleChatAbout("landing_page")}
                disabled={disabled}
                onPrev={() => goBack(currentStep - 1)}
              />
            ) : stepKey === "margin" && answers.products?.selectedImages?.length > 0 ? (
              <IntakeMarginCard
                products={answers.products.selectedImages}
                previousData={answers.margin}
                onSelect={(val) => handleSelect("margin", val)}
                onChatAbout={() => handleChatAbout("margin")}
                disabled={disabled}
                onPrev={() => goBack(currentStep - 1)}
              />
            ) : (
              <IntakeQuestionCard
                question={currentQuestion}
                options={stepKey === "budget" ? getBudgetOptions() : (questionData?.options || [])}
                selected={answers[stepKey]}
                onSelect={(val) => handleSelect(stepKey, val)}
                onChatAbout={() => handleChatAbout(stepKey)}
                onSkip={() => handleSkip(stepKey)}
                skippable={stepKey === "landing_page"}
                disabled={disabled}
                onNext={currentStep < steps.length - 2 ? advance : undefined}
                onPrev={currentStep > 0 ? () => goBack(currentStep - 1) : undefined}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Footer with keyboard hints */}
      <div className="flex items-center justify-between px-4 py-2 bg-slate/3 border-t border-slate/10">
        <span className="text-[11px] text-slate/60">
          ←→ questions · ↑↓ options · Enter to select
        </span>
        {currentStep > 0 && !isConfirmStep && (
          <button
            type="button"
            onClick={() => goBack(currentStep - 1)}
            className="text-[11px] text-slate/40 hover:text-slate/60 transition-colors"
          >
            ← Back
          </button>
        )}
      </div>
    </div>
  );
}
