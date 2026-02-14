"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";

/**
 * Visual @ indicator with tooltip. Styled like AspectRatioSelector.
 * Shows "Type @ to reference image" on hover.
 */
export default function AtMentionButton() {
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div
      className="relative"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <span
        className="flex items-center justify-center px-2 py-1 text-xs font-medium border border-slate/40 rounded-lg cursor-default"
        aria-label="Type @ to reference image"
      >
        <span className="nav-glow-text">@</span>
      </span>
      <AnimatePresence>
        {showTooltip && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.1 }}
            className="absolute bottom-full left-0 mb-2 px-2 py-1.5 text-xs text-paper bg-ink border border-slate/30 rounded shadow-lg whitespace-nowrap z-[9999]"
          >
            Type @ to reference image
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
