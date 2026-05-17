"use client";

import { useState, useCallback, useMemo } from "react";
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  ArrowPathIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@heroicons/react/24/outline";
import { mutate as globalMutate } from "swr";
import { useBusinessLogo } from "./useBusinessLogo";
import StrategistIntakeProductPicker from "./StrategistIntakeProductPicker";
import StrategistProductPricingCard from "./StrategistProductPricingCard";
import StrategistBudgetScheduleCard from "./StrategistBudgetScheduleCard";
import StrategistIntakeGeo from "./StrategistIntakeGeo";
import StrategistIntakeMetaPixel from "./StrategistIntakeMetaPixel";
import StrategistIntakeCustomerList from "./StrategistIntakeCustomerList";
import StrategistIntakeSubNiche from "./StrategistIntakeSubNiche";
import StrategistIntakeCatalog from "./StrategistIntakeCatalog";

/**
 * Multi-step wizard for 2+ intake questions in a single turn.
 *
 * The LLM surfaces this via request_intake_wizard when it wants to ask
 * multiple independent gaps together (e.g. geo + customer_list, or
 * product + economics + budget). Each step renders the matching strategist
 * intake card in EMBEDDED mode — chrome is suppressed, the card bubbles
 * its validated payload up via onChange, and this wizard holds the
 * combined answers until the user clicks Submit on the final step.
 *
 * Submit posts the full batch to /api/strategist/intake-submit-wizard,
 * which processes each card payload server-side and returns a combined
 * trigger_message for runSyntheticTrigger.
 *
 * For N=1, the strategist prompt is told to use request_intake_card
 * (single) instead — but this wizard handles N=1 gracefully if it ever
 * arrives.
 */

const CARD_COMPONENTS = {
  product_pick: StrategistIntakeProductPicker,
  product_pricing: StrategistProductPricingCard,
  budget_schedule: StrategistBudgetScheduleCard,
  geo: StrategistIntakeGeo,
  meta_pixel: StrategistIntakeMetaPixel,
  customer_list: StrategistIntakeCustomerList,
  sub_niche: StrategistIntakeSubNiche,
  catalog: StrategistIntakeCatalog,
};

// User-facing step labels — pulled from card_type so the wizard header
// reads in plain language ("Product economics" not "product_pricing").
const STEP_LABELS = {
  product_pick: "Pick a product",
  product_pricing: "Product economics",
  budget_schedule: "Budget & timeline",
  geo: "Where to target",
  meta_pixel: "Pixel",
  customer_list: "Customer audience",
  sub_niche: "Compliance",
  catalog: "Catalog",
};

export default function StrategistWizardCard({
  request,
  conversationId,
  onSendMessage,
  disabled,
}) {
  const logoUrl = useBusinessLogo();
  const cards = useMemo(() => request?.cards || [], [request]);

  const [step, setStep] = useState(0);
  // Answers keyed by card_type. Each step's embedded card writes its
  // validated payload here via onChange (or null when not yet valid).
  const [answers, setAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [submitted, setSubmitted] = useState(false);

  if (cards.length === 0) return null;

  const currentCard = cards[step];
  const CurrentComponent = CARD_COMPONENTS[currentCard?.card_type] || null;
  const currentStepLabel = STEP_LABELS[currentCard?.card_type] || "Question";
  const currentAnswer = answers[currentCard?.card_type] || null;

  const isFirstStep = step === 0;
  const isLastStep = step === cards.length - 1;
  const canAdvance = currentAnswer != null;
  const isLocked = disabled || submitting || submitted;

  const handleStepChange = useCallback((cardType, payload) => {
    setAnswers((prev) => ({ ...prev, [cardType]: payload }));
  }, []);

  const handleNext = useCallback(() => {
    if (!canAdvance) return;
    setStep((s) => Math.min(s + 1, cards.length - 1));
  }, [canAdvance, cards.length]);

  const handleBack = useCallback(() => {
    setStep((s) => Math.max(s - 1, 0));
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!canAdvance || submitting || submitted) return;
    // Validate all steps have answers — the user shouldn't be able to
    // reach Submit without filling every step (Next is disabled until
    // current step is valid). Belt-and-suspenders.
    const missing = cards.find((c) => !answers[c.card_type]);
    if (missing) {
      setSubmitError(`${STEP_LABELS[missing.card_type] || missing.card_type} is incomplete`);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      // Order answers by step order so the server processes them in the
      // sequence the user filled them in.
      const orderedAnswers = cards.map((c) => answers[c.card_type]);
      const res = await fetch("/api/strategist/intake-submit-wizard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: conversationId,
          cards: orderedAnswers,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "save_failed");
      }
      const data = await res.json();
      setSubmitted(true);

      // Optimistically nudge the conversation cache so any UI watching
      // working_draft sees the new values before the next chat turn lands.
      // Specific fields vary by card_type — easier to let the next stream
      // round-trip refresh than enumerate every case here.
      if (conversationId) {
        globalMutate(
          `/api/conversations/${conversationId}`,
          undefined,
          { revalidate: true }
        );
      }

      if (data?.trigger_message) {
        onSendMessage?.(data.trigger_message, null, {
          source: "intake-submit-wizard",
          card_types: cards.map((c) => c.card_type),
        });
      }
    } catch (err) {
      console.error("[StrategistWizardCard] submit failed:", err);
      setSubmitError(err.message || "save_failed");
    } finally {
      setSubmitting(false);
    }
  }, [canAdvance, submitting, submitted, cards, answers, conversationId, onSendMessage]);

  return (
    <div className="mt-3 rounded-xl border border-plum/25 overflow-hidden bg-plum/5 shadow-sm">
      {/* Header — single chrome for the whole wizard. Shows step progress + the
          current question label. Logo anchors visually like single-card chrome. */}
      <div className="px-4 py-3 border-b border-plum/15 flex items-center gap-3">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="" className="w-10 h-10 rounded-md object-cover bg-paper" />
        ) : (
          <div className="w-10 h-10 rounded-md bg-plum/10 border border-plum/15" />
        )}
        <div className="flex flex-col gap-0.5 min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[14px] font-semibold text-ink truncate">{currentStepLabel}</span>
            <span className="text-[11px] uppercase tracking-wide font-medium text-plum/70 shrink-0">
              Step {step + 1} of {cards.length}
            </span>
          </div>
          {currentCard?.reason && (
            <span className="text-[12px] leading-snug text-ink/60">{currentCard.reason}</span>
          )}
        </div>
      </div>

      {/* Progress dots — subtle visual indicator across the top of the body. */}
      <div className="px-4 pt-3 flex items-center gap-1.5">
        {cards.map((c, i) => {
          const isCurrent = i === step;
          const isFilled = answers[c.card_type] != null;
          return (
            <div
              key={`${c.card_type}-${i}`}
              className={`h-1 flex-1 rounded-full transition-colors ${
                isCurrent
                  ? "bg-plum"
                  : isFilled
                    ? "bg-plum/50"
                    : "bg-slate/15"
              }`}
              aria-label={`${STEP_LABELS[c.card_type] || c.card_type}${isCurrent ? " (current)" : isFilled ? " (complete)" : ""}`}
            />
          );
        })}
      </div>

      {/* Active step body */}
      <div
        className={`px-4 py-3 ${submitted ? "pointer-events-none opacity-60" : ""}`}
        aria-disabled={submitted || undefined}
      >
        {CurrentComponent ? (
          <CurrentComponent
            request={currentCard}
            conversationId={conversationId}
            onSendMessage={onSendMessage}
            disabled={isLocked}
            embedded={true}
            onChange={(payload) => handleStepChange(currentCard.card_type, payload)}
            initialValue={currentAnswer}
          />
        ) : (
          <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-amber-200/60 bg-amber-50/50">
            <ExclamationTriangleIcon className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
            <p className="text-[12px] text-ink/75 leading-snug">
              Unsupported question type: <code>{currentCard?.card_type}</code>
            </p>
          </div>
        )}
      </div>

      {/* Footer — Back / Next or Submit */}
      <div className="px-4 py-3 border-t border-plum/15 flex items-center justify-between gap-2 bg-paper/50">
        <button
          type="button"
          onClick={handleBack}
          disabled={isFirstStep || isLocked}
          className="inline-flex items-center gap-1 text-[13px] font-medium text-ink/70 hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed px-2 py-1.5 rounded-md transition-colors"
        >
          <ChevronLeftIcon className="w-3.5 h-3.5" />
          Back
        </button>

        {isLastStep ? (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canAdvance || isLocked}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-paper bg-plum hover:bg-plum/90 disabled:opacity-40 disabled:cursor-not-allowed px-3.5 py-1.5 rounded-md transition-colors"
          >
            {submitting ? (
              <>
                <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" /> Saving…
              </>
            ) : (
              "Submit"
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleNext}
            disabled={!canAdvance || isLocked}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-paper bg-plum hover:bg-plum/90 disabled:opacity-40 disabled:cursor-not-allowed px-3.5 py-1.5 rounded-md transition-colors"
          >
            Next
            <ChevronRightIcon className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {submitError && (
        <div className="px-4 pb-3">
          <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-red-200/60 bg-red-50/50">
            <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
            <p className="text-[12px] text-ink/75 leading-snug">Couldn&apos;t save: {submitError}. Try again.</p>
          </div>
        </div>
      )}
      {submitted && (
        <div className="px-4 pb-3 flex items-center gap-1.5">
          <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-600" />
          <p className="text-[12px] text-ink/60">Saved. Continuing the plan…</p>
        </div>
      )}
    </div>
  );
}
