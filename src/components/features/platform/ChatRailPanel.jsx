"use client";

import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { PlusIcon, ClockIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

// Single glass panel in the left rail holding two stacked rows: a plus button
// that starts a fresh conversation (newChatSignal bridge) and a clock button
// that opens chat history (librarySignal bridge → HomeChatLibrary modal). The
// panel's width is driven by the parent column (the sidebar's animated width),
// so it expands in lockstep with the sidebar and reveals each row's label,
// mirroring the SidebarButton tooltip + label behavior.
export default function ChatRailPanel() {
  const { triggerNewChat, triggerLibrary, isMenuExpanded } = useWorkspace();

  return (
    <div className="w-full shrink-0 flex flex-col bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm overflow-hidden">
      <RailRow
        icon={PlusIcon}
        label="New chat"
        onClick={triggerNewChat}
        isMenuExpanded={isMenuExpanded}
      />
      <RailRow
        icon={ClockIcon}
        label="History"
        onClick={triggerLibrary}
        isMenuExpanded={isMenuExpanded}
      />
    </div>
  );
}

function RailRow({ icon: Icon, label, onClick, isMenuExpanded }) {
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
        onClick={onClick}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        aria-label={label}
        className={`h-12 w-full flex items-center text-slate hover:text-ink hover:bg-paper/90 transition-colors duration-200 ${
          isMenuExpanded ? "gap-3 px-4" : "justify-center"
        }`}
      >
        <Icon className="w-5 h-5 shrink-0" />
        <AnimatePresence initial={false}>
          {isMenuExpanded && (
            <motion.span
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -6 }}
              transition={{ duration: 0.18, ease: [0.4, 0, 0.2, 1] }}
              className="truncate whitespace-nowrap text-sm"
            >
              {label}
            </motion.span>
          )}
        </AnimatePresence>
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
