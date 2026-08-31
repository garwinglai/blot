"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";

/**
 * Visual @ indicator with tooltip.
 * Shows "Type @ to reference product" on hover.
 */
export default function ProductHintButton({ onClick }) {
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div
      className="relative"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <button
        type="button"
        onClick={onClick}
        onMouseDown={(e) => e.preventDefault()}
        className="flex items-center justify-center px-2 py-1 text-xs font-medium border border-slate/40 rounded-lg transition-colors hover:bg-paper/5 hover:border-slate/60"
        aria-label="Reference a product"
      >
        <span className="brand-sweep-text-on-dark font-semibold">@</span>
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
            Reference a product
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
