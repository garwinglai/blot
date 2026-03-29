"use client";

import { useState, useCallback } from "react";
import { ChatBubbleLeftIcon } from "@heroicons/react/24/outline";
import useIntakeNavigation from "./useIntakeNavigation";
import BudgetExplainer from "./BudgetExplainer";
import BudgetCustomInput from "./BudgetCustomInput";

const fmt = (cents) =>
  `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

/**
 * Budget-specific intake card with explainer block, curated options,
 * two-field custom input, and "chat more" escape hatch.
 */
export default function IntakeBudgetCard({
  options = [],
  selected,
  onSelect,
  onChatAbout,
  disabled,
  onPrev,
  explainer,
}) {
  const [focusedIndex, setFocusedIndex] = useState(0);
  const totalOptions = options.length + 1; // +1 for chat

  const handleSelect = (idx) => {
    if (disabled) return;
    if (idx < options.length) {
      const opt = options[idx];
      if (opt.isCustomInput) return; // focus inputs instead
      onSelect(opt);
    } else if (idx === options.length) {
      onChatAbout?.();
    }
  };

  const handleCustomSubmit = useCallback(
    (dailyCents, durationDays) => {
      const total = dailyCents * durationDays;
      onSelect({
        id: "budget_custom",
        label: `${fmt(dailyCents)}/day for ${durationDays} days (${fmt(total)} total)`,
        dailyCents,
        durationDays,
        isCustom: true,
      });
    },
    [onSelect]
  );

  useIntakeNavigation({
    optionCount: totalOptions,
    focusedIndex,
    setFocusedIndex,
    onSelect: handleSelect,
    onCancel: () => {},
    disabled,
    onPrev,
  });

  return (
    <div className="flex flex-col gap-1" role="listbox">
      <BudgetExplainer explainer={explainer} />

      {options.map((opt, i) => {
        const isFocused = focusedIndex === i;
        const isSelected = selected?.id === opt.id;

        if (opt.isCustomInput) {
          return (
            <BudgetCustomInput
              key={opt.id}
              index={i}
              isFocused={isFocused}
              selected={selected}
              disabled={disabled}
              onFocus={() => setFocusedIndex(i)}
              onSubmit={handleCustomSubmit}
            />
          );
        }

        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => handleSelect(i)}
            onMouseEnter={() => setFocusedIndex(i)}
            disabled={disabled}
            className={`
              group flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border
              ${isFocused ? "border-plum/40 bg-slate/5" : "border-transparent hover:border-plum/40 hover:bg-slate/5"}
              ${disabled ? "cursor-not-allowed opacity-60" : ""}
            `}
            role="option"
            aria-selected={isSelected}
          >
            <span
              className={`
                w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-medium mt-0.5
                ${isFocused ? "bg-ink text-paper border-ink" : "border-slate/30 text-slate/70"}
              `}
            >
              {i + 1}
            </span>
            <div className="flex flex-col gap-0.5 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-medium leading-snug text-ink">
                  {opt.label}
                </span>
                {opt.recommended && (
                  <span className="text-[10px] text-plum/70 font-medium shrink-0">
                    Recommended
                  </span>
                )}
              </div>
              {opt.description && (
                <span className="text-[12px] leading-snug text-slate/70">
                  {opt.description}
                </span>
              )}
            </div>
            {isFocused && !disabled && (
              <span className="text-[11px] text-slate/40 mt-1 shrink-0">↵</span>
            )}
          </button>
        );
      })}

      {/* Chat more option */}
      <button
        type="button"
        onClick={() => handleSelect(options.length)}
        onMouseEnter={() => setFocusedIndex(options.length)}
        disabled={disabled}
        className={`
          flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border
          ${focusedIndex === options.length ? "border-plum/40 bg-slate/5" : "border-transparent hover:border-plum/40 hover:bg-slate/5"}
          ${disabled ? "cursor-not-allowed opacity-60" : ""}
        `}
      >
        <span className="w-6 h-6 rounded-full flex items-center justify-center shrink-0">
          <ChatBubbleLeftIcon className="w-4 h-4 shrink-0 text-slate/50" />
        </span>
        <span className="text-[14px] text-slate/70">Chat more about this</span>
      </button>
    </div>
  );
}
