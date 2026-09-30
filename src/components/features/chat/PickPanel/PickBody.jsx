"use client";

import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import PickRow from "./PickRow";

/** Same curve and length as the ad picture's open/close (AdBriefs), so the two feel alike. */
const EASE = [0.22, 0.61, 0.36, 1];

/**
 * The picker's list, folding into the title row and back out.
 *
 * ⚠️ THE HEIGHT ANIMATES, AND THE LIST STAYS MOUNTED. Unmounting would drop the rows the
 * header's aria-controls points at, and snap instead of fold. Folded, it is `inert`, so
 * the checkboxes cannot be tabbed to while they are out of sight. Reduced motion gets
 * the end state at once.
 *
 * New rows (Generate more, or an idea of their own) scroll the list to the bottom, so what
 * was just added is in sight (owner call 2026-09-29). Never on the first paint.
 */
export default function PickBody({ id, open, groups, chosen, onToggle, ideas = [], onToggleIdea = null, over }) {
  const reduceMotion = useReducedMotion();
  const listRef = useRef(null);
  const total = groups.reduce((n, g) => n + g.items.length, 0) + ideas.length;
  const seen = useRef(total);
  useEffect(() => {
    const grew = total > seen.current;
    seen.current = total;
    const el = listRef.current;
    if (grew && el) el.scrollTo({ top: el.scrollHeight, behavior: reduceMotion ? "auto" : "smooth" });
  }, [total, reduceMotion]);
  return (
    <motion.div
      id={id}
      initial={false}
      animate={{ height: open ? "auto" : 0, opacity: open ? 1 : 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.24, ease: EASE }}
      inert={!open}
      aria-hidden={!open}
      className="overflow-hidden"
    >
      <div ref={listRef} className="max-h-[45vh] overflow-y-auto overscroll-contain px-1 pb-1">
        {groups.map((group) => (
          <div key={group.label || "all"} className="pt-2">
            {/* The flat picker has no headings: the owner picks concepts, not angles. */}
            {group.label && <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-plum">{group.label}</p>}
            {group.items.map((item) => (
              <PickRow key={item.id} id={item.id} text={item.text} copy={item.copy} detail={item.detail} checked={chosen.has(item.id)} onToggle={() => onToggle(item.id)} />
            ))}
          </div>
        ))}
        {ideas.length > 0 && (
          <div className="pt-2">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-plum">Your ideas</p>
            {ideas.map((idea) => (
              <PickRow key={idea.key} id="" text={idea.text} checked={idea.checked} onToggle={() => onToggleIdea?.(idea.key)} />
            ))}
          </div>
        )}
      </div>
      {over && (
        <p className="px-4 pt-1 pb-1 text-[12px] text-apricot-deep">More than your budget reads cleanly, so each ad gets less spend and takes longer to call.</p>
      )}
    </motion.div>
  );
}
