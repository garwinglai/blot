"use client";

import { useState, useEffect, useCallback } from "react";
import { CheckCircleIcon, ChatBubbleLeftIcon, ExclamationTriangleIcon } from "@heroicons/react/24/solid";
import { Button } from "@/components/ui/Button";
import { computeDurationOptions } from "@/lib/ads/business/budgetComputation";

function hasExpandedDisplay() {
  return false;
}

const fmt = (cents) => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

function BudgetClarification({ answer, onResolve }) {
  const [phase, setPhase] = useState("cadence"); // "cadence" | "duration"

  const handlePerDay = () => {
    const total = answer.rawCents * 14;
    onResolve({
      ...answer,
      dailyCents: answer.rawCents,
      durationDays: 14,
      needsReview: false,
      ambiguousCadence: false,
      label: `${fmt(answer.rawCents)}/day for 14 days (${fmt(total)} total)`,
    });
  };

  const handleTotal = () => setPhase("duration");

  const handleDuration = (opt) => {
    onResolve({
      ...answer,
      dailyCents: opt.dailyCents,
      durationDays: opt.days,
      totalCents: answer.rawCents,
      needsReview: false,
      ambiguousCadence: false,
      label: `${fmt(answer.rawCents)} total — ${fmt(opt.dailyCents)}/day for ${opt.days} days`,
    });
  };

  if (phase === "cadence") {
    return (
      <div className="flex flex-col gap-1.5 pl-[calc(1rem+12px)] mt-1">
        <span className="text-[12px] text-slate/60">Is {fmt(answer.rawCents)} per day or your total budget?</span>
        <div className="flex gap-2">
          <button type="button" onClick={handlePerDay} className="text-[12px] px-2.5 py-1 rounded-md bg-sky/10 text-sky hover:bg-sky/20 transition-colors">Per day</button>
          <button type="button" onClick={handleTotal} className="text-[12px] px-2.5 py-1 rounded-md bg-sky/10 text-sky hover:bg-sky/20 transition-colors">Total budget</button>
        </div>
      </div>
    );
  }

  const options = computeDurationOptions(answer.rawCents);
  return (
    <div className="flex flex-col gap-1.5 pl-[calc(1rem+12px)] mt-1">
      <span className="text-[12px] text-slate/60">How long should the campaign run?</span>
      <div className="flex flex-col gap-1">
        {options.map((opt) => (
          <button key={opt.days} type="button" onClick={() => handleDuration(opt)} className={`flex items-center gap-2 text-[12px] px-2.5 py-1.5 rounded-md text-left transition-colors ${opt.recommended ? "bg-sky/10 text-sky ring-1 ring-sky/20" : "bg-slate/5 text-ink hover:bg-slate/10"}`}>
            <span className="font-medium">{opt.days} days</span>
            <span className="text-slate/50">—</span>
            <span>{fmt(opt.dailyCents)}/day</span>
            <span className="text-slate/40">({opt.label})</span>
            {opt.recommended && <span className="text-[10px] text-sky/70 ml-auto">recommended</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

const STEP_LABELS = {
  products: "Products",
  landing_page: "Landing page",
  margin: "Profit margin",
  goal: "Goal",
  budget: "Budget",
};

/**
 * Final confirmation step — shows summary of all answers with Submit/Cancel.
 */
export default function IntakeConfirmCard({
  answers = {},
  onSubmit,
  onCancel,
  onEditStep,
  onResolveAnswer,
  disabled,
  onPrev,
  initialNotes = "",
}) {
  const [additionalNotes, setAdditionalNotes] = useState(initialNotes);
  // ArrowLeft to go back to last question
  const handleKeyDown = useCallback(
    (e) => {
      if (disabled) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") { e.preventDefault(); onPrev?.(); }
    },
    [disabled, onPrev]
  );
  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);
  const answerEntries = Object.entries(answers);
  const deferredCount = answerEntries.filter(([_, a]) => a?.deferred).length;
  const needsReviewCount = answerEntries.filter(([_, a]) => a?.needsReview).length;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink/80">Review your answers before we draft the plan:</p>
      <div className="flex flex-col gap-1.5">
        {answerEntries.map(([key, answer]) => {
          const label = STEP_LABELS[key] || key;
          const isDeferred = answer?.deferred === true;
          const isSkipped = answer?.skipped === true;
          let displayValue = isDeferred
            ? "Needs discussion"
            : isSkipped
              ? "Skipped"
              : answer?.label || answer?.value || JSON.stringify(answer);
          // Append creative status counts for products
          if (key === "products" && answer?.imageStatus && !isDeferred && !isSkipped) {
            const statuses = Object.values(answer.imageStatus);
            const ready = statuses.filter((s) => s === "ready").length;
            const needsWork = statuses.filter((s) => s === "needs_work").length;
            if (ready + needsWork > 0) {
              const parts = [];
              if (ready) parts.push(`${ready} ready`);
              if (needsWork) parts.push(`${needsWork} need work`);
              displayValue += ` (${parts.join(", ")})`;
            }
          }
          return (
            <div key={key} className="flex flex-col">
              <button
                type="button"
                onClick={() => onEditStep?.(key)}
                disabled={disabled}
                className="flex items-center gap-3 px-3 py-2 rounded-lg text-left hover:bg-slate/5 transition-colors group"
              >
                {answer?.needsReview ? (
                  <ExclamationTriangleIcon className="w-4 h-4 text-red-400 shrink-0" />
                ) : isDeferred ? (
                  <ChatBubbleLeftIcon className="w-4 h-4 text-amber-500 shrink-0" />
                ) : isSkipped ? (
                  <span className="w-4 h-4 flex items-center justify-center text-slate/40 shrink-0">—</span>
                ) : (
                  <CheckCircleIcon className="w-4 h-4 text-emerald-500 shrink-0" />
                )}
                <span className="text-[12px] text-slate/60 w-24 shrink-0">{label}</span>
                <span className={`text-[14px] flex-1 ${answer?.needsReview ? "text-red-500" : isDeferred ? "text-amber-600" : isSkipped ? "text-slate/40" : "text-ink"} ${hasExpandedDisplay(key, answer) ? "" : "truncate"}`}>
                  {displayValue}
                </span>
                <span className={`text-[11px] transition-colors ${answer?.needsReview ? "text-red-400 font-medium" : "text-slate/30 group-hover:text-slate/60"}`}>
                  {answer?.needsReview ? "update →" : "edit"}
                </span>
              </button>
              {key === "budget" && answer?.ambiguousCadence && (
                <BudgetClarification answer={answer} onResolve={(resolved) => onResolveAnswer?.(key, resolved)} />
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-1 pt-2 border-t border-slate/10">
        <label className="text-[13px] text-ink/70 font-medium">
          Anything else you'd like to add?
        </label>
        <textarea
          value={additionalNotes}
          onChange={(e) => setAdditionalNotes(e.target.value)}
          placeholder="E.g., I want to focus on retargeting, or I have a big sale coming up..."
          className="w-full rounded-lg border border-slate/20 bg-paper px-3 py-2 text-[14px] text-ink placeholder:text-slate/40 focus:outline-none focus:ring-1 focus:ring-sky/30 resize-none"
          rows={2}
          disabled={disabled}
        />
      </div>

      <div className="flex items-center gap-3 pt-2">
        <Button
          variant="primary"
          size="sm"
          onClick={() => onSubmit(additionalNotes)}
          disabled={disabled || needsReviewCount > 0}
        >
          {needsReviewCount > 0
            ? `Update ${needsReviewCount} item${needsReviewCount > 1 ? "s" : ""} to continue`
            : deferredCount === 0
              ? "Draft my campaign plan"
              : `Continue — let's discuss ${deferredCount} question${deferredCount > 1 ? "s" : ""} first`}
        </Button>
        <button
          type="button"
          onClick={onCancel}
          disabled={disabled}
          className="text-[13px] text-slate/50 hover:text-slate/70 transition-colors px-2 py-1"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
