"use client";

import { useState, useCallback } from "react";

/**
 * Two-field numeric budget input: $/day + duration in days.
 * Shows live total and a submit button when both fields have values.
 */
export default function BudgetCustomInput({
  index,
  isFocused,
  selected,
  disabled,
  onFocus,
  onSubmit,
}) {
  const [daily, setDaily] = useState(() => {
    if (selected?.isCustom && selected?.dailyCents) return String(selected.dailyCents / 100);
    return "";
  });
  const [days, setDays] = useState(() => {
    if (selected?.isCustom && selected?.durationDays) return String(selected.durationDays);
    return "14";
  });

  const dailyNum = parseInt(daily) || 0;
  const daysNum = parseInt(days) || 0;
  const total = dailyNum * daysNum;
  const canSubmit = dailyNum >= 5 && daysNum >= 1 && !disabled;

  const handleSubmit = useCallback(() => {
    if (!canSubmit) return;
    onSubmit(dailyNum * 100, daysNum);
  }, [canSubmit, dailyNum, daysNum, onSubmit]);

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div
      className={`
        flex flex-col gap-2 px-3 py-2.5 rounded-lg transition-colors border
        ${isFocused ? "border-plum/40 bg-slate/5" : "border-transparent hover:border-plum/40 hover:bg-slate/5"}
        ${disabled ? "cursor-not-allowed opacity-60" : ""}
      `}
      onMouseEnter={onFocus}
    >
      <div className="flex items-center gap-3">
        <span
          className={`
            w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-medium
            ${isFocused ? "bg-ink text-paper border-ink" : "border-slate/30 text-slate/70"}
          `}
        >
          {index + 1}
        </span>
        <span className="text-[14px] font-medium text-ink">Set your own budget</span>
      </div>

      <div className="flex items-center gap-2 pl-9">
        <div className="flex items-center gap-1">
          <span className="text-[13px] text-slate/60">$</span>
          <input
            type="number"
            min="5"
            value={daily}
            onChange={(e) => setDaily(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={onFocus}
            placeholder="100"
            disabled={disabled}
            className="w-20 bg-transparent border-b border-slate/30 focus:border-plum/60 text-[14px] text-ink outline-none text-center py-0.5"
          />
          <span className="text-[13px] text-slate/60">/day</span>
        </div>
        <span className="text-[13px] text-slate/40">for</span>
        <div className="flex items-center gap-1">
          <input
            type="number"
            min="1"
            max="90"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={onFocus}
            placeholder="14"
            disabled={disabled}
            className="w-14 bg-transparent border-b border-slate/30 focus:border-plum/60 text-[14px] text-ink outline-none text-center py-0.5"
          />
          <span className="text-[13px] text-slate/60">days</span>
        </div>
      </div>

      {dailyNum > 0 && daysNum > 0 && (
        <div className="flex items-center justify-between pl-9">
          <span className="text-[12px] text-slate/50">
            Total: ${total.toLocaleString()}
          </span>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="text-[12px] font-medium text-plum hover:text-plum/80 transition-colors disabled:opacity-40"
          >
            Use this budget
          </button>
        </div>
      )}
    </div>
  );
}
