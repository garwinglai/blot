"use client";

import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDoubleLeftIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

// Standalone glass button that sits above the sidebar — opens chat history
// (the HomeChatLibrary modal) via the workspace librarySignal bridge. Square
// with the same corner radius as AppSidebar. Its width is driven by the parent
// column (which the sidebar's own animated width dictates), so it expands in
// lockstep with the sidebar and reveals the "History" label, mirroring the
// SidebarButton tooltip + label behavior.
export default function ChatHistoryButton() {
  const { triggerLibrary, isMenuExpanded } = useWorkspace();
  const [hover, setHover] = useState(false);
  const buttonRef = useRef(null);
  const [tooltipY, setTooltipY] = useState(0);
  const [tooltipX, setTooltipX] = useState(0);

  const showTooltip = !isMenuExpanded && hover;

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
        onClick={triggerLibrary}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        aria-label="History"
        className={`h-14 w-full shrink-0 flex items-center bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm text-slate hover:text-ink hover:bg-paper/90 transition-colors duration-200 ${
          isMenuExpanded ? "gap-3 px-4" : "justify-center"
        }`}
      >
        <ChevronDoubleLeftIcon className="w-5 h-5 shrink-0" />
        <AnimatePresence initial={false}>
          {isMenuExpanded && (
            <motion.span
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -6 }}
              transition={{ duration: 0.18, ease: [0.4, 0, 0.2, 1] }}
              className="truncate whitespace-nowrap text-sm"
            >
              History
            </motion.span>
          )}
        </AnimatePresence>
      </button>
      {showTooltip && createPortal(
        <span
          style={{ top: tooltipY, left: tooltipX, transform: "translateY(-50%)" }}
          className="fixed rounded-md bg-coal px-2 py-1 text-xs text-white whitespace-nowrap shadow-md z-[9999] pointer-events-none"
        >
          History
        </span>,
        document.body
      )}
    </>
  );
}
