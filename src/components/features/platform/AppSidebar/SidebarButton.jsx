"use client";

import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";

export default function SidebarButton({ icon: Icon, label, active, onClick, expanded, disabled, measure }) {
  const [hover, setHover] = useState(false);
  const buttonRef = useRef(null);
  const [tooltipY, setTooltipY] = useState(0);
  const [tooltipX, setTooltipX] = useState(0);

  const showTooltip = !expanded && hover;

  useEffect(() => {
    if (showTooltip && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setTooltipY(rect.top + rect.height / 2);
      setTooltipX(rect.right + 8);
    }
  }, [showTooltip]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={onClick}
        disabled={disabled}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className={`relative flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm transition-colors ${
          active ? "nav-glow-text" : "text-slate hover:text-ink"
        } ${disabled ? "opacity-40 pointer-events-none" : ""}`}
      >
        {active && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r nav-glow-dot" />
        )}
        <Icon className="w-5 h-5 shrink-0" />
        {/* The mirror renders labels statically (measure) so its width is exact.
            In the live nav the label slides+fades with the width: in on expand,
            out on collapse, so it never pops. */}
        {measure ? (
          expanded && <span className="whitespace-nowrap">{label}</span>
        ) : (
          <AnimatePresence initial={false}>
            {expanded && (
              <motion.span
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -6 }}
                transition={{ duration: 0.18, ease: [0.4, 0, 0.2, 1] }}
                className="truncate whitespace-nowrap"
              >
                {label}
              </motion.span>
            )}
          </AnimatePresence>
        )}
      </button>
      {showTooltip && createPortal(
        <span
          style={{ top: tooltipY, left: tooltipX, transform: "translateY(-50%)" }}
          className="fixed rounded-md bg-coal px-2 py-1 text-xs text-white whitespace-nowrap shadow-md z-[9999] pointer-events-none"
        >
          {label}
        </span>,
        document.body
      )}
    </>
  );
}
