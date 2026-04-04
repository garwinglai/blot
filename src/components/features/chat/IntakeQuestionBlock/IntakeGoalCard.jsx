"use client";

import { useEffect, useMemo } from "react";
import { ChatBubbleLeftIcon } from "@heroicons/react/24/outline";

const TOP_OBJECTIVES = ["OUTCOME_SALES", "OUTCOME_TRAFFIC"];

/**
 * Goal selection — numbered radio options matching the budget card style.
 * Sales + Traffic as top options, rest in "More" section. Recommended pre-highlighted.
 */
export default function IntakeGoalCard({ goalOptions = [], selected, onSelect, onChatAbout, disabled, onPrev }) {
  useEffect(() => {
    const handler = (e) => {
      if (disabled || ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); onPrev?.(); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [disabled, onPrev]);

  const allGoals = useMemo(() =>
    goalOptions.flatMap((o) => o.isDropdown ? (o.dropdownOptions || []) : [o]),
    [goalOptions]
  );
  const topGoals = useMemo(() => allGoals.filter((g) => TOP_OBJECTIVES.includes(g.objectiveKey)), [allGoals]);
  const moreGoals = useMemo(() => allGoals.filter((g) => !TOP_OBJECTIVES.includes(g.objectiveKey)), [allGoals]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1" role="listbox">
        {topGoals.map((goal, i) => (
          <GoalOption key={goal.id} goal={goal} index={i}
            isSelected={selected?.objectiveKey === goal.objectiveKey}
            onSelect={onSelect} disabled={disabled} />
        ))}
        {moreGoals.map((goal, i) => (
          <GoalOption key={goal.id} goal={goal} index={topGoals.length + i}
            isSelected={selected?.objectiveKey === goal.objectiveKey}
            onSelect={onSelect} disabled={disabled} />
        ))}
      </div>
      {onChatAbout && (
        <button type="button" onClick={onChatAbout} disabled={disabled}
          className="flex items-center gap-1.5 px-3 py-1 text-[12px] text-slate/50 hover:text-slate/70 transition-colors">
          <ChatBubbleLeftIcon className="w-3.5 h-3.5" /> Chat about this
        </button>
      )}
    </div>
  );
}

function GoalOption({ goal, index, isSelected, onSelect, disabled }) {
  return (
    <button type="button" onClick={() => onSelect(goal)} disabled={disabled}
      className={`group flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border ${
        isSelected ? "border-plum/40 bg-slate/5" : "border-transparent hover:border-plum/40 hover:bg-slate/5"
      } ${disabled ? "cursor-not-allowed opacity-60" : ""}`} role="option" aria-selected={isSelected}>
      <span className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-medium mt-0.5 ${
        isSelected ? "bg-ink text-paper border-ink" : "border-slate/30 text-slate/70"
      }`}>{index + 1}</span>
      <div className="flex flex-col gap-0.5 min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[14px] font-medium leading-snug text-ink">{goal.label}</span>
          {goal.recommended && <span className="text-[10px] text-plum/70 font-medium shrink-0">Recommended</span>}
        </div>
        {goal.description && <span className="text-[12px] leading-snug text-slate/70">{goal.description}</span>}
      </div>
    </button>
  );
}
