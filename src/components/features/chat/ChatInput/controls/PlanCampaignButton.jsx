"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";

/**
 * Toolbar "Plan a campaign" entry point.
 *
 * Click → fires onStartPlanning (parent posts a synthetic plan-start trigger
 * to the chat stream route). The route creates working_draft + surfaces the
 * first intake card; PlanningPill picks it up automatically once metadata
 * refetches.
 *
 * When a plan is already in progress (isPlanning), the button stays mounted
 * but flips to a disabled "Plan in motion" state — preserves the user's
 * mental anchor (the toolbar layout doesn't shift), while preventing a
 * second plan-start from being kicked off. The PlanningPill carries the
 * affordance to resume / cancel from there.
 */
export default function PlanCampaignButton({ onStartPlanning, isPlanning = false, disabled = false }) {
  const [showTooltip, setShowTooltip] = useState(false);

  const inactive = disabled || isPlanning;
  const label = isPlanning ? "Planning" : "Plan";
  const tooltip = isPlanning ? "A plan is already in progress" : "Plan a campaign";

  return (
    <div
      className="relative"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <button
        type="button"
        onClick={() => {
          if (inactive) return;
          console.log("[blot:client:plan-button] toolbar clicked");
          onStartPlanning?.();
        }}
        onMouseDown={(e) => e.preventDefault()}
        disabled={inactive}
        className={`flex items-center justify-center px-2 py-1 text-xs font-medium border rounded-lg transition-colors disabled:cursor-not-allowed disabled:hover:bg-transparent ${
          isPlanning
            ? "border-plum/50 bg-plum/10 hover:bg-plum/10"
            : "border-slate/40 hover:bg-paper/5 hover:border-slate/60 disabled:opacity-40 disabled:hover:border-slate/40"
        }`}
        aria-label={tooltip}
      >
        {isPlanning ? (
          <span className="inline-flex items-center gap-1.5 text-cream/80">
            <span
              aria-hidden="true"
              className="inline-block w-1.5 h-1.5 rounded-full bg-plum"
            />
            {label}
          </span>
        ) : (
          <span className="nav-glow-text">{label}</span>
        )}
      </button>
      <AnimatePresence>
        {showTooltip && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.1 }}
            className="absolute bottom-full left-0 mb-2 px-2 py-1.5 text-xs text-cream bg-coal border border-slate/30 rounded shadow-lg whitespace-nowrap z-[9999]"
          >
            {tooltip}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
