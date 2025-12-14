"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";

export default function MentionHintButton({ hint }) {
  const [showTooltip, setShowTooltip] = useState(false);

  // / gets the animated nav-glow effect, @ and # get grape
  const triggerClass = hint.trigger === "/" ? "nav-glow-text" : "text-grape";

  return (
    <div className="relative">
      <div
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        className="flex items-center gap-1 px-2 py-1 text-xs border border-paper/30 rounded"
      >
        <span className={triggerClass}>{hint.trigger}</span>
        <span className="text-paper/60">{hint.label}</span>
      </div>

      <AnimatePresence>
        {showTooltip && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute top-full left-0 mt-2 px-2 py-1 text-xs text-paper bg-ink border border-slate/30 rounded whitespace-nowrap z-50"
          >
            {hint.tooltip}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
