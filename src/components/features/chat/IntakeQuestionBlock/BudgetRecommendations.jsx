"use client";

import { AnimatePresence, motion } from "motion/react";

/**
 * Clickable recommendation cards with stacked layout.
 * Tag → daily amount → duration/total. Selected card expands description.
 */
export default function BudgetRecommendations({ options = [], selectedId, onSelect, disabled }) {
  if (!options.length) return null;

  return (
    <div className="flex flex-col gap-1" role="listbox">
      {options.map((opt) => {
        const isSelected = selectedId === opt.id;

        return (
          <button
            key={opt.id}
            type="button"
            role="option"
            aria-selected={isSelected}
            onClick={() => onSelect(opt)}
            disabled={disabled}
            className={`group w-full text-left rounded-lg px-3 py-2 transition-colors border flex items-start gap-3 ${
              isSelected
                ? "border-slate/30 bg-slate/5"
                : "border-slate/15 hover:border-slate/30 hover:bg-slate/3"
            } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
          >
            <span className={`mt-1 w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors ${
              isSelected ? "border-ink" : "border-slate/30 group-hover:border-slate/50"
            }`}>
              {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-ink" />}
            </span>

            <div className="flex-1 min-w-0">
              <span className="text-[10px] font-medium text-slate/50 uppercase tracking-wide">{opt.tag}</span>
              <p className="text-[14px] font-semibold text-ink leading-snug">{opt.dailyLabel}</p>
              <p className="text-[12px] text-slate/60">{opt.detailLabel}</p>
              <AnimatePresence>
                {isSelected && (
                  <motion.p
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="text-[12px] leading-snug text-slate/70 mt-1 overflow-hidden"
                  >
                    {opt.description}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
          </button>
        );
      })}
    </div>
  );
}
