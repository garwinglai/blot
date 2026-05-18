"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { SparklesIcon } from "@heroicons/react/24/outline";

/**
 * Toolbar "Plan a campaign" entry point.
 *
 * Click → fires onStartPlanning (parent posts a synthetic plan-start trigger
 * to the chat stream route). The route creates working_draft + surfaces the
 * first intake card; PlanningPill picks it up automatically once metadata
 * refetches.
 *
 * Hidden when isPlanning is true (a plan is already in progress and the
 * PlanningPill carries the affordance to resume / cancel). Suppresses
 * double-trigger affordance.
 */
export default function PlanCampaignButton({ onStartPlanning, isPlanning = false, disabled = false }) {
  const [showTooltip, setShowTooltip] = useState(false);

  if (isPlanning) return null;

  return (
    <div
      className="relative"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <button
        type="button"
        onClick={() => {
          console.log("[blot:client:plan-button] toolbar clicked");
          onStartPlanning?.();
        }}
        onMouseDown={(e) => e.preventDefault()}
        disabled={disabled}
        className="flex items-center gap-1 px-2 py-1 text-xs font-medium border border-slate/40 rounded-lg transition-colors hover:bg-paper/5 hover:border-slate/60 disabled:opacity-40 disabled:cursor-not-allowed"
        aria-label="Plan a campaign"
      >
        <SparklesIcon className="w-3.5 h-3.5" />
        <span>Plan</span>
      </button>
      <AnimatePresence>
        {showTooltip && !disabled && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.1 }}
            className="absolute bottom-full left-0 mb-2 px-2 py-1.5 text-xs text-paper bg-ink border border-slate/30 rounded shadow-lg whitespace-nowrap z-[9999]"
          >
            Plan a campaign
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
