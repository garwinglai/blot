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
  canvas: 85, // image editor opens at 85%; resizable (50–90%) via its right-edge handle
};

export default function WorkspaceShell() {
  const { activePanel, closePanel } = useWorkspace();
  const containerRef = useRef(null);
  const [panelPct, setPanelPct] = useState(DEFAULT_PANEL_PCT);
  const [isDragging, setIsDragging] = useState(false);
  // Remember the last opened panel so the canvas overlay stays in overlay mode
  // while it animates closed (shrinking width → 0) instead of snapping back to
  // in-flow the instant activePanel becomes null.
  const lastPanelRef = useRef(null);
  useEffect(() => {
    if (activePanel) lastPanelRef.current = activePanel;
  }, [activePanel]);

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
    // Canvas floats over the chat, so it gets its own 50–90% range; side panels
    // keep the 20–80% range that leaves the chat usable.
    const isCanvas = activePanel === "canvas";
    const min = isCanvas ? 50 : MIN_PANEL_PCT;
    const max = isCanvas ? 90 : MAX_PANEL_PCT;
    const onMove = (e) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setPanelPct(Math.min(max, Math.max(min, pct)));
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
  }, [isDragging, activePanel]);

  // Single persistent container: animate width 0 ↔ panelPct based on whether
  // any panel is active. The container never unmounts, so the panels rendered
  // inside ContextPanel keep their state across open/close cycles.
  //
  // Canvas is the exception: it floats ON TOP of the chat (absolute overlay)
  // instead of claiming side width, so the chat stays full-width underneath.
  // Treat it as a canvas overlay while canvas is active AND while it's closing
  // (activePanel null but canvas was the last panel), so the close shrinks.
  const isCanvasOverlay = activePanel === "canvas" || (!activePanel && lastPanelRef.current === "canvas");
  const canvasOpen = activePanel === "canvas";
  return (
    <div ref={containerRef} className="relative flex flex-1 min-h-0 overflow-hidden px-4 pb-1">
      <motion.div
        animate={
          isCanvasOverlay
            // Left-anchored overlay; chat peeks on the right. Width is the
            // resizable panelPct (right edge at panelPct% of the container).
            // Closing shrinks width → 0 (and fades) while staying an overlay.
            ? { opacity: canvasOpen ? 1 : 0, width: canvasOpen ? `calc(${panelPct}% - 1.75rem)` : 0 }
            : { width: activePanel ? `calc(${panelPct}% - 0.5rem)` : 0, opacity: activePanel ? 1 : 0 }
        }
        transition={{ duration: isDragging ? 0 : 0.25, ease: "easeInOut" }}
        className={
          isCanvasOverlay
            // bg-paper makes the overlay opaque so the chat behind it is hidden.
            ? "absolute z-30 top-0 bottom-1 left-4 min-h-0 overflow-hidden bg-paper rounded-2xl"
            : "min-h-0 overflow-hidden shrink-0"
        }
        aria-hidden={!activePanel}
      >
        <ContextPanel onClose={closePanel} />
      </motion.div>
      {(canvasOpen || (activePanel && !isCanvasOverlay)) ? (
        <div
          onMouseDown={handleMouseDown}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panel"
          className={
            canvasOpen
              // Absolutely positioned at the overlay's right edge (panelPct%).
              ? "absolute z-40 top-0 bottom-1 w-4 flex items-center justify-center cursor-col-resize group"
              : "shrink-0 w-4 flex items-center justify-center cursor-col-resize group relative"
          }
          style={canvasOpen ? { left: `calc(${panelPct}% - 0.5rem)` } : undefined}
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
