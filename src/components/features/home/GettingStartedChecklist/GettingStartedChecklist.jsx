"use client";

import { useState, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import ChecklistCard from "./ChecklistCard";
import ChecklistComplete from "./ChecklistComplete";
import { buildItems, CHECKLIST_LAYOUT_ID } from "./checklistItems";
import { useChecklistItemAction } from "./useChecklistItemAction";

export default function GettingStartedChecklist({ checklist, onDismiss, onMarkComplete, onCelebrationStart, onCelebrationEnd }) {
  const [expanded, setExpanded] = useState(false);
  const [celebrationPhase, setCelebrationPhase] = useState(null);
  const [glowPlayed, setGlowPlayed] = useState(false);
  const prevCountRef = useRef(null);
  const containerRef = useRef(null);
  const runItemAction = useChecklistItemAction(onMarkComplete);

  const items = buildItems(checklist);
  const showGlow = !glowPlayed && items.some((i) => !i.completed);
  const completedCount = items.filter((i) => i.completed).length;

  // Detect all-complete transition
  useEffect(() => {
    if (prevCountRef.current === null) { prevCountRef.current = completedCount; return; }
    if (completedCount === items.length && prevCountRef.current < items.length && !celebrationPhase) {
      onCelebrationStart?.();
      if (!expanded) setExpanded(true);
      const t1 = setTimeout(() => setCelebrationPhase("celebrating"), 700);
      const t2 = setTimeout(() => setCelebrationPhase("exiting"), 2200);
      const t3 = setTimeout(() => onCelebrationEnd?.(), 2700);
      return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
    }
    prevCountRef.current = completedCount;
  }, [completedCount]);

  // Click outside to minimize
  useEffect(() => {
    if (!expanded) return;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) setExpanded(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [expanded]);

  const handleItemClick = (item) => { runItemAction(item); };

  const cardContent = celebrationPhase ? (
    <ChecklistComplete />
  ) : (
    <ChecklistCard items={items} completedCount={completedCount} onItemClick={handleItemClick} onCollapse={() => setExpanded(false)} onDismiss={onDismiss} />
  );

  return (
    <motion.div
      ref={containerRef}
      className="relative z-30 hidden sm:block"
      animate={celebrationPhase === "exiting" ? { opacity: 0, scale: 0.9, y: -8 } : { opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.25, 0.1, 0.25, 1] }}
    >
      <AnimatePresence mode="wait">
        {!expanded ? (
          <motion.div
            key="pill"
            layout
            // Shared with the inline WelcomeChecklist: when the user leaves the
            // welcome screen, the big list morphs into this pill instead of
            // popping out of nowhere in the corner.
            layoutId={CHECKLIST_LAYOUT_ID}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="relative"
          >
            {showGlow && <span className="checklist-glow-ring" aria-hidden="true" onAnimationEnd={() => setGlowPlayed(true)} />}
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className={`relative z-10 flex items-center gap-2 px-3 py-1.5 bg-paper/90 backdrop-blur-sm border border-slate/20 rounded-full shadow-sm text-xs text-slate hover:text-ink transition-colors ${showGlow ? "checklist-pulse" : ""}`}
            >
              <span>Getting Started</span>
              <span className="text-plum font-medium">{completedCount}/{items.length}</span>
              <ChevronDownIcon className="w-3 h-3" />
            </button>
          </motion.div>
        ) : (
          <motion.div
            key="card"
            layout
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="absolute right-0 top-full mt-2 bg-paper/90 backdrop-blur-md border border-slate/20 rounded-2xl shadow-md w-72 p-4"
          >
            {cardContent}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
