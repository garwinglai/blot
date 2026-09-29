"use client";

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
 */
export default function PickBody({ id, open, groups, chosen, onToggle, over }) {
  const reduceMotion = useReducedMotion();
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
      <div className="max-h-[45vh] overflow-y-auto overscroll-contain px-1 pb-1">
        {groups.map((group) => (
          <div key={group.label} className="pt-2">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-plum">{group.label}</p>
            {group.items.map((item) => (
              <PickRow key={item.id} id={item.id} text={item.text} checked={chosen.has(item.id)} onToggle={() => onToggle(item.id)} />
            ))}
          </div>
        ))}
      </div>
      {over && (
        <p className="px-4 pt-1 pb-1 text-[12px] text-apricot-deep">More than your budget reads cleanly, so each ad gets less spend and takes longer to call.</p>
      )}
    </motion.div>
  );
}
