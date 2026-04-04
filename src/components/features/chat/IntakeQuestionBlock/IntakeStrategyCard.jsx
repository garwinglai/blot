"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import { ChevronDownIcon, ChatBubbleLeftIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import BudgetCustomInput from "./BudgetCustomInput";
import ViabilityWarning from "../ViabilityWarning";
import useViabilityCheck from "./useViabilityCheck";

const fmt = (cents) => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

/**
 * Combined goal + budget card with inline viability feedback.
 * Goal pills at top, budget options below, viability warning inline.
 */
export default function IntakeStrategyCard({
  goalOptions = [],
  budgetByObjective = {},
  explainerByObjective = {},
  initialGoal,
  initialBudget,
  onSelect,
  onChatAbout,
  disabled,
  onPrev,
  businessModel,
  industryCategory,
  allGoalsFlat = [],
}) {
  const [localGoal, setLocalGoal] = useState(initialGoal || null);
  const [localBudget, setLocalBudget] = useState(initialBudget || null);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  // ArrowLeft to go back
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

  const handleGoalSelect = useCallback((goal) => {
    const objectiveChanged = goal.objectiveKey !== localGoal?.objectiveKey;
    setLocalGoal(goal);
    if (objectiveChanged) setLocalBudget(null);
    setDropdownOpen(false);
  }, [localGoal?.objectiveKey]);

  const objectiveKey = localGoal?.objectiveKey || "OUTCOME_SALES";
  const budgetOptions = useMemo(() => {
    const resolved = budgetByObjective[objectiveKey] || budgetByObjective.OUTCOME_SALES || [];
    return [...resolved, { id: "budget_custom", label: "Set your own budget", isCustomInput: true }];
  }, [objectiveKey, budgetByObjective]);
  const explainer = explainerByObjective[objectiveKey] || null;

  const handleBudgetSelect = useCallback((opt) => {
    setLocalBudget(opt);
  }, []);

  const handleCustomBudget = useCallback((dailyCents, durationDays) => {
    const total = dailyCents * durationDays;
    setLocalBudget({
      id: "budget_custom",
      label: `${fmt(dailyCents)}/day for ${durationDays} days (${fmt(total)} total)`,
      dailyCents,
      durationDays,
      isCustom: true,
    });
  }, []);

  const viability = useViabilityCheck({
    answers: { goal: localGoal, budget: localBudget },
    businessModel,
    industryCategory,
  });

  const handleViabilityAction = useCallback((remedy) => {
    if (remedy.type === "objective" && remedy.objective) {
      const match = allGoalsFlat.find((o) => o.objectiveKey === remedy.objective);
      if (match) handleGoalSelect(match);
    }
    // "budget" remedy: no-op — user is already on budget section
  }, [allGoalsFlat, handleGoalSelect]);

  const handleContinue = () => {
    if (localGoal && localBudget) onSelect(localGoal, localBudget);
  };

  // Split top-level goals from dropdown
  const topGoals = goalOptions.filter((o) => !o.isDropdown);
  const moreGroup = goalOptions.find((o) => o.isDropdown);

  return (
    <div className="flex flex-col gap-3">
      {/* Goal pills */}
      <GoalPills
        topGoals={topGoals}
        moreGroup={moreGroup}
        selected={localGoal}
        onSelect={handleGoalSelect}
        dropdownOpen={dropdownOpen}
        onToggleDropdown={() => setDropdownOpen((v) => !v)}
        disabled={disabled}
      />

      {/* Budget section — visible when goal is selected */}
      {localGoal && (
        <>
          <div className="flex flex-col gap-1" role="listbox">
            {budgetOptions.map((opt, i) => {
              if (opt.isCustomInput) {
                return (
                  <BudgetCustomInput
                    key={opt.id}
                    index={i}
                    isFocused={false}
                    selected={localBudget}
                    disabled={disabled}
                    onFocus={() => {}}
                    onSubmit={handleCustomBudget}
                  />
                );
              }
              const isSelected = localBudget?.id === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleBudgetSelect(opt)}
                  disabled={disabled}
                  className={`group flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border ${
                    isSelected ? "border-plum/40 bg-slate/5" : "border-transparent hover:border-plum/40 hover:bg-slate/5"
                  } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
                  role="option"
                  aria-selected={isSelected}
                >
                  <span className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-medium mt-0.5 ${
                    isSelected ? "bg-ink text-paper border-ink" : "border-slate/30 text-slate/70"
                  }`}>
                    {i + 1}
                  </span>
                  <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-medium leading-snug text-ink">{opt.label}</span>
                      {opt.recommended && <span className="text-[10px] text-plum/70 font-medium shrink-0">Recommended</span>}
                    </div>
                    {opt.description && <span className="text-[12px] leading-snug text-slate/70">{opt.description}</span>}
                  </div>
                </button>
              );
            })}
          </div>

          {viability && (
            <ViabilityWarning
              viability={viability}
              onAction={viability.learningPhaseRisk !== "healthy" ? handleViabilityAction : undefined}
            />
          )}
        </>
      )}

      <div className="flex items-center gap-2 pt-1">
        <Button variant="primary" size="sm" onClick={handleContinue} disabled={disabled || !localGoal || !localBudget}>
          Continue
        </Button>
        {onChatAbout && (
          <button
            type="button"
            onClick={onChatAbout}
            disabled={disabled}
            className="flex items-center gap-1.5 text-[12px] text-slate/50 hover:text-slate/70 transition-colors px-2 py-1"
          >
            <ChatBubbleLeftIcon className="w-3.5 h-3.5" />
            Chat more about this
          </button>
        )}
      </div>
    </div>
  );
}

function GoalPills({ topGoals, moreGroup, selected, onSelect, dropdownOpen, onToggleDropdown, disabled }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-1.5">
        {topGoals.map((goal) => {
          const isActive = selected?.objectiveKey === goal.objectiveKey;
          return (
            <button
              key={goal.id}
              type="button"
              onClick={() => onSelect(goal)}
              disabled={disabled}
              className={`px-3 py-1.5 rounded-full text-[13px] font-medium transition-colors border ${
                isActive
                  ? "bg-ink text-paper border-ink"
                  : "border-slate/20 text-ink hover:border-slate/40 hover:bg-slate/5"
              } ${disabled ? "opacity-60" : ""}`}
            >
              {goal.tag || goal.label}
            </button>
          );
        })}
        {moreGroup && (
          <button
            type="button"
            onClick={onToggleDropdown}
            disabled={disabled}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-[13px] font-medium transition-colors border border-slate/20 text-slate/60 hover:border-slate/40 hover:bg-slate/5 ${disabled ? "opacity-60" : ""}`}
          >
            More
            <ChevronDownIcon className={`w-3 h-3 transition-transform ${dropdownOpen ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      {dropdownOpen && moreGroup?.dropdownOptions?.map((sub) => (
        <button
          key={sub.id}
          type="button"
          onClick={() => onSelect(sub)}
          disabled={disabled}
          className={`flex items-start gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
            selected?.objectiveKey === sub.objectiveKey ? "bg-plum/5" : "hover:bg-slate/5"
          } ${disabled ? "opacity-60" : ""}`}
        >
          <div className="flex flex-col gap-0.5 min-w-0 flex-1">
            <span className="text-[14px] font-medium text-ink">
              {sub.label}
              {sub.tag && <span className="text-slate/40 font-normal"> ({sub.tag})</span>}
            </span>
            {sub.description && <span className="text-[12px] leading-snug text-slate/70">{sub.description}</span>}
          </div>
        </button>
      ))}
    </div>
  );
}
