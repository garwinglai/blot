"use client";

import { motion } from "motion/react";
import { ChevronDownIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { CHECKLIST_COPY } from "@/lib/tutorial/tutorialScript";

/**
 * The checklist's title row: the count, the open and close toggle, and Hide
 * for good. `layout="position"` keeps it unsquashed while the box flies in.
 */
export default function TutorialChecklistHeader({ open, onToggle, done, total, onHide }) {
  return (
    <motion.div layout="position" className="flex items-center gap-1 pr-1.5">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex flex-1 items-center gap-2 px-3 py-2.5 text-left"
      >
        <span className="text-[13px] font-medium text-ink">{CHECKLIST_COPY.title}</span>
        <span className="text-[11px] tabular-nums text-slate">{done} of {total}</span>
        <ChevronDownIcon className={`ml-auto h-3.5 w-3.5 text-slate transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <button
        type="button"
        onClick={onHide}
        title={CHECKLIST_COPY.hide}
        aria-label={CHECKLIST_COPY.hide}
        className="rounded-md p-1 text-slate transition-colors hover:bg-slate/10 hover:text-ink"
      >
        <XMarkIcon className="h-4 w-4" />
      </button>
    </motion.div>
  );
}
