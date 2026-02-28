"use client";

import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { Button } from "@/components/ui/Button";
import { getIntentOptions } from "@/playbooks/adIntentPlaybook";

const TOOLTIP_OFFSET = 12;
const TOOLTIP_WIDTH = 260;

export default function AdIntentChoice({ options, recommendedId, onSelect, disabled, objective }) {
  const [selectedId, setSelectedId] = useState(recommendedId || null);
  const [hoveredId, setHoveredId] = useState(null);
  const [tooltipStyle, setTooltipStyle] = useState({});
  const [tooltipShowRight, setTooltipShowRight] = useState(true);
  const rowRefs = useRef({});
  const opts = options?.length ? options : getIntentOptions(objective);

  useEffect(() => {
    if (!hoveredId || !rowRefs.current[hoveredId]) return;
    const rect = rowRefs.current[hoveredId].getBoundingClientRect();
    const spaceRight = window.innerWidth - rect.right;
    const showRight = spaceRight >= TOOLTIP_WIDTH + TOOLTIP_OFFSET + 16;
    const left = showRight ? rect.right + TOOLTIP_OFFSET : rect.left - TOOLTIP_OFFSET - TOOLTIP_WIDTH;
    const tooltipHeight = 80;
    const top = Math.max(8, Math.min(rect.top + rect.height / 2 - tooltipHeight / 2, window.innerHeight - tooltipHeight - 8));
    setTooltipShowRight(showRight);
    setTooltipStyle({ position: "fixed", left, top, zIndex: 99999 });
  }, [hoveredId]);

  const handleSelect = (opt) => {
    if (!disabled) setSelectedId(opt.id);
  };

  const handleConfirm = () => {
    if (!disabled && selectedId && onSelect) {
      const opt = opts.find((o) => o.id === selectedId);
      const angleId = opt?.sendValue ?? selectedId;
      const label = opt?.label ?? null;
      onSelect(angleId, label);
    }
  };

  const tooltipMap = Object.fromEntries(opts.filter((o) => o.tooltip).map((o) => [o.id, o.tooltip]));
  const tooltipText = hoveredId ? tooltipMap[hoveredId] : null;

  return (
    <div className="mt-3 space-y-3" role="group" aria-label="Choose ad intent">
      <div className="rounded-lg border border-slate/10 overflow-hidden">
        {opts.map((opt, i) => {
          const isRecommended = opt.id === recommendedId;
          const isSelected = opt.id === selectedId;
          const hasTooltip = opt.tooltip;
          return (
            <div
              key={opt.id}
              ref={(el) => (rowRefs.current[opt.id] = el)}
              onMouseEnter={() => hasTooltip && setHoveredId(opt.id)}
              onMouseLeave={() => setHoveredId(null)}
            >
              <button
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
            </div>
          );
        })}
      </div>
      {tooltipText && typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            <motion.div
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -8 }}
              transition={{ duration: 0.15 }}
              style={tooltipStyle}
              className={`w-[260px] bg-paper border border-silver/30 rounded-xl shadow-xl p-4 ${tooltipShowRight ? "border-l-2 border-l-plum/60" : "border-r-2 border-r-plum/60"}`}
            >
              <p className="text-sm text-ink leading-relaxed">{tooltipText}</p>
            </motion.div>
          </AnimatePresence>,
          document.body
        )}
      <div className="flex justify-end">
        <Button
          variant="primary"
          size="sm"
          onClick={handleConfirm}
          disabled={disabled || !selectedId}
        >
          Draft Ads
        </Button>
      </div>
    </div>
  );
}
