"use client";

import { useState, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import ChecklistCard from "./ChecklistCard";
import ChecklistComplete from "./ChecklistComplete";
import ChecklistPill from "./ChecklistPill";
import { buildItems } from "./checklistItems";
import { useChecklistItemAction } from "./useChecklistItemAction";

export default function GettingStartedChecklist({ checklist, onDismiss, onMarkComplete, onCelebrationStart, onCelebrationEnd }) {
  const [expanded, setExpanded] = useState(false);
  const [celebrationPhase, setCelebrationPhase] = useState(null);
  const [glowPlayed, setGlowPlayed] = useState(false);
  const prevCountRef = useRef(null);
  const containerRef = useRef(null);
  const runItemAction = useChecklistItemAction(onMarkComplete);
  const { restartWelcome } = useWorkspace();

  // Collapse on the way out so the pill is back to its resting state whenever
  // the user closes the tour again.
  const handleSeeMore = () => {
    setExpanded(false);
    restartWelcome();
  };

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
    <ChecklistCard items={items} completedCount={completedCount} onItemClick={handleItemClick} onCollapse={() => setExpanded(false)} onDismiss={onDismiss} onSeeMore={handleSeeMore} />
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
            // Scales up as it arrives, so the welcome tour collapsing toward
            // this corner hands off to something growing rather than to a pill
            // that was already sitting there.
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
            className="relative"
          >
            {showGlow && <span className="checklist-glow-ring" aria-hidden="true" onAnimationEnd={() => setGlowPlayed(true)} />}
            <ChecklistPill
              completedCount={completedCount}
              total={items.length}
              glow={showGlow}
              onExpand={() => setExpanded(true)}
            />
          </motion.div>
        ) : (
          <motion.div
            key="card"
            layout
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="absolute right-0 top-full mt-2 bg-paper/95 backdrop-blur-md border border-slate/20 rounded-2xl shadow-md w-80 p-4"
          >
            {cardContent}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
