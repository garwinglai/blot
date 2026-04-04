"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import BudgetCustomInput from "./BudgetCustomInput";
import ViabilityWarning from "../ViabilityWarning";
import useViabilityCheck from "./useViabilityCheck";

const fmt = (cents) => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

/**
 * Budget selection — numbered radio options with recommended tag.
 * Custom input behind a link. Viability warning only on amber.
 */
export default function IntakeBudgetCard({
  budgetOptions = [],
  selected,
  onSelect,
  disabled,
  onPrev,
  goalAnswer,
  businessModel,
  industryCategory,
}) {
  const recommended = useMemo(() => budgetOptions.find((o) => o.recommended), [budgetOptions]);
  const [localBudget, setLocalBudget] = useState(selected || recommended || null);
  const [showCustom, setShowCustom] = useState(false);

  useEffect(() => {
    const handler = (e) => {
      if (disabled || ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); onPrev?.(); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [disabled, onPrev]);

  const viability = useViabilityCheck({
    answers: { goal: goalAnswer, budget: localBudget },
    businessModel,
    industryCategory,
  });
  const showViability = viability && viability.learningPhaseRisk !== "healthy";

  const handleViabilityAction = useCallback((remedy) => {
    if (remedy.type === "objective") onPrev?.();
  }, [onPrev]);

  const handleCustomBudget = useCallback((dailyCents, durationDays) => {
    const total = dailyCents * durationDays;
    setLocalBudget({
      id: "budget_custom",
      label: `${fmt(dailyCents)}/day for ${durationDays} days (${fmt(total)} total)`,
      dailyCents, durationDays, isCustom: true,
    });
  }, []);

  const coreOptions = budgetOptions.filter((o) => !o.isCustomInput);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1" role="listbox">
        {coreOptions.map((opt, i) => (
          <BudgetOption key={opt.id} opt={opt} index={i}
            isSelected={localBudget?.id === opt.id} onSelect={setLocalBudget} disabled={disabled} />
        ))}
      </div>

      {!showCustom ? (
        <button type="button" onClick={() => setShowCustom(true)}
          className="text-[12px] text-slate/50 hover:text-slate/70 transition-colors text-left px-3 py-1">
          Set your own budget
        </button>
      ) : (
        <BudgetCustomInput index={coreOptions.length} isFocused={false} selected={localBudget}
          disabled={disabled} onFocus={() => {}} onSubmit={handleCustomBudget} />
      )}

      {showViability && <ViabilityWarning viability={viability} onAction={handleViabilityAction} />}

      <div>
        <Button variant="primary" size="sm" onClick={() => { if (localBudget) onSelect(localBudget); }}
          disabled={disabled || !localBudget}>
          Continue
        </Button>
      </div>
    </div>
  );
}

function BudgetOption({ opt, index, isSelected, onSelect, disabled }) {
  return (
    <button type="button" onClick={() => onSelect(opt)} disabled={disabled}
      className={`group flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border ${
        isSelected ? "border-plum/40 bg-slate/5" : "border-transparent hover:border-plum/40 hover:bg-slate/5"
      } ${disabled ? "cursor-not-allowed opacity-60" : ""}`} role="option" aria-selected={isSelected}>
      <span className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-medium mt-0.5 ${
        isSelected ? "bg-ink text-paper border-ink" : "border-slate/30 text-slate/70"
      }`}>{index + 1}</span>
      <div className="flex flex-col gap-0.5 min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[14px] font-medium leading-snug text-ink">{opt.label}</span>
          {opt.recommended && <span className="text-[10px] text-plum/70 font-medium shrink-0">Recommended</span>}
        </div>
        {opt.description && <span className="text-[12px] leading-snug text-slate/70">{opt.description}</span>}
      </div>
    </button>
  );
}
