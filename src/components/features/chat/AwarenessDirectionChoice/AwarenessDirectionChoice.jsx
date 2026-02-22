"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { getAwarenessOptions } from "@/playbooks/awarenessDirectionPlaybook";

export default function AwarenessDirectionChoice({ options, recommendedId, onSelect, disabled }) {
  const [selectedId, setSelectedId] = useState(recommendedId || null);
  const opts = options?.length ? options : getAwarenessOptions();

  const handleSelect = (opt) => {
    if (!disabled) setSelectedId(opt.id);
  };

  const handleConfirm = () => {
    if (!disabled && selectedId && onSelect) {
      onSelect(selectedId);
    }
  };

  return (
    <div className="mt-3 space-y-3" role="group" aria-label="Choose awareness direction">
      <div className="rounded-lg border border-slate/10 overflow-hidden">
        {opts.map((opt, i) => {
          const isRecommended = opt.id === recommendedId;
          const isSelected = opt.id === selectedId;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelect(opt)}
              disabled={disabled}
              className={`
                group w-full flex items-center gap-3 px-4 py-3.5 text-left transition-colors duration-150
                ${i > 0 ? "border-t border-slate/10" : ""}
                ${disabled ? "cursor-not-allowed opacity-50" : "hover:bg-slate/5 active:bg-slate/10"}
                ${isSelected ? "bg-slate/5" : ""}
              `}
            >
              <span
                className={`
                  shrink-0 w-4 h-4 rounded-full border transition-colors flex items-center justify-center
                  ${disabled ? "border-slate/30" : isSelected ? "border-ink bg-ink" : "border-slate/40 group-hover:border-slate/60"}
                `}
                aria-hidden
              >
                {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-paper" />}
              </span>
              <span className={`flex-1 text-[15px] font-medium leading-snug min-w-0 ${disabled ? "text-slate" : "text-ink"}`}>
                {opt.label}
              </span>
              {isRecommended && (
                <span className="text-[11px] text-slate uppercase tracking-wider shrink-0">
                  Recommended
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="flex justify-end">
        <Button
          variant="primary"
          size="sm"
          onClick={handleConfirm}
          disabled={disabled || !selectedId}
        >
          Generate creatives
        </Button>
      </div>
    </div>
  );
}
