"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import ContextPanel from "./ContextPanel";
import PersistentChatPanel from "./PersistentChatPanel";

const MIN_PANEL_PCT = 20;
const MAX_PANEL_PCT = 80;
const DEFAULT_PANEL_PCT = 50;

// Per-panel open-time defaults. When the active panel changes to one of
// these keys, we snap the width to the listed pct. The user can still
// drag to resize once it's open — this is just the initial value each
// time the panel opens.
const PANEL_OPEN_DEFAULTS = {
  campaigns: 63, // campaign detail has dense plan/launch tables
  plan: 63, // plan brief has the same dense math/table layout
};

export default function WorkspaceShell() {
  const { activePanel, closePanel } = useWorkspace();
  const containerRef = useRef(null);
  const [panelPct, setPanelPct] = useState(DEFAULT_PANEL_PCT);
  const [isDragging, setIsDragging] = useState(false);

  // Reset to the per-panel default every time the active panel changes.
  // Effect fires only on activePanel transitions, so dragging the splitter
  // mid-session doesn't get clobbered.
  useEffect(() => {
    if (!activePanel) return;
    const next = PANEL_OPEN_DEFAULTS[activePanel] ?? DEFAULT_PANEL_PCT;
    setPanelPct(next);
  }, [activePanel]);

  const handleMouseDown = useCallback((e) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setPanelPct(Math.min(MAX_PANEL_PCT, Math.max(MIN_PANEL_PCT, pct)));
    };
    const onUp = () => setIsDragging(false);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [isDragging]);

  // Single persistent container: animate width 0 ↔ panelPct based on whether
  // any panel is active. The container never unmounts, so the panels rendered
  // inside ContextPanel keep their state across open/close cycles.
  return (
    <div ref={containerRef} className="flex flex-1 min-h-0 overflow-hidden px-4 pb-1">
      <motion.div
        animate={{
          width: activePanel ? `calc(${panelPct}% - 0.5rem)` : 0,
          opacity: activePanel ? 1 : 0,
        }}
        transition={{ duration: isDragging ? 0 : 0.25, ease: "easeInOut" }}
        className="min-h-0 overflow-hidden shrink-0"
        aria-hidden={!activePanel}
      >
        <ContextPanel onClose={closePanel} />
      </motion.div>
      {activePanel ? (
        <div
          onMouseDown={handleMouseDown}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panel"
          className="shrink-0 w-4 flex items-center justify-center cursor-col-resize group relative"
        >
          <motion.div
            animate={{
              opacity: isDragging ? [0.9, 1, 0.9] : 0.6,
              backgroundPositionY: ["0%", "200%"],
            }}
            whileHover={!isDragging ? { opacity: 0.85 } : undefined}
            transition={{
              opacity: isDragging
                ? { duration: 1.4, repeat: Infinity, ease: "easeInOut" }
                : { duration: 0.25, ease: "easeOut" },
              backgroundPositionY: { duration: 3.5, repeat: Infinity, ease: "linear" },
            }}
            style={{
              background:
                "linear-gradient(180deg, var(--color-plum) 0%, var(--color-apricot) 25%, var(--color-grape) 50%, var(--color-apricot) 75%, var(--color-plum) 100%)",
              backgroundSize: "100% 300%",
              boxShadow: isDragging
                ? "0 0 10px rgba(121, 93, 165, 0.35), 0 0 18px rgba(244, 167, 152, 0.15)"
                : undefined,
            }}
            className={[
              "rounded-full transition-[width,height] duration-200 ease-out",
              isDragging ? "w-[5px] h-8" : "w-[3px] h-10",
            ].join(" ")}
          />
        </div>
      ) : null}
      <div className="flex-1 min-h-0 min-w-0 overflow-hidden">
        <PersistentChatPanel />
      </div>
    </div>
  );
}
