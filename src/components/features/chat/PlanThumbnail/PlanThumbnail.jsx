"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { DocumentTextIcon } from "@heroicons/react/24/outline";

export default function PlanThumbnail({ onClick, shouldAnimate }) {
  const [glowPlayed, setGlowPlayed] = useState(false);
  const showGlow = shouldAnimate && !glowPlayed;

  return (
    <motion.div
      initial={shouldAnimate ? { opacity: 0, scale: 0.8 } : false}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
      className="relative flex-shrink-0"
    >
      {showGlow && (
        <span
          className="plan-thumbnail-glow"
          aria-hidden="true"
          onAnimationEnd={() => setGlowPlayed(true)}
        />
      )}
      <motion.button
        type="button"
        onClick={onClick}
        title="View campaign plan"
        whileHover={{ scale: 1.07 }}
        whileTap={{ scale: 0.93 }}
        transition={{ type: "spring", stiffness: 400, damping: 17 }}
        className={`relative z-10 w-11 h-11 rounded-lg bg-paper border border-slate/20 flex items-center justify-center hover:border-plum/30 hover:shadow-sm active:bg-slate/5 transition-all duration-150 cursor-pointer ${showGlow ? "plan-thumbnail-pulse" : ""}`}
      >
        <DocumentTextIcon className="w-5 h-5 text-plum" />
      </motion.button>
    </motion.div>
  );
}
