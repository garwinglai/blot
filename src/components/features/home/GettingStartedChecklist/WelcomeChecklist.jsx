"use client";

import { motion } from "motion/react";
import { CheckCircleIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon as CheckCircleSolid } from "@heroicons/react/24/solid";
import { buildItems, CHECKLIST_LAYOUT_ID } from "./checklistItems";
import { useChecklistItemAction } from "./useChecklistItemAction";

/**
 * The checklist as the main event on the first home visit after onboarding,
 * in place of the old "What can Blot do?" prompt.
 *
 * Any click here leaves the welcome screen. The shared CHECKLIST_LAYOUT_ID
 * means motion animates this list into the corner pill on the way out, so the
 * checklist visibly moves to where it lives from then on rather than blinking
 * out of existence.
 */
export default function WelcomeChecklist({ checklist, onMarkComplete, onLeaveWelcome }) {
  const items = buildItems(checklist);
  const runItemAction = useChecklistItemAction(onMarkComplete);
  const completedCount = items.filter((i) => i.completed).length;

  const handleItemClick = (item) => {
    if (runItemAction(item)) onLeaveWelcome?.();
  };

  return (
    <motion.div layoutId={CHECKLIST_LAYOUT_ID} className="text-left">
      {/* Why the list is ordered the way it is. Meta is the one hard
          requirement, and the rest of the steps are what make the output
          good, so the user can judge for themselves what to do first
          instead of reading six equal-looking chores. */}
      <p className="text-[13px] leading-relaxed text-slate mb-5">
        Connect Meta to analyze and run campaigns. The more context you give Blot,
        the more accurate your campaigns and analysis.
      </p>

      <div className="flex items-baseline justify-between mb-2.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate/60">
          Getting Started
        </span>
        <span className="text-[11px] text-slate">
          {completedCount} of {items.length}
        </span>
      </div>

      <div className="h-1 rounded-full bg-slate/10 mb-3">
        <div
          className="h-1 rounded-full bg-plum transition-all duration-500"
          style={{ width: `${(completedCount / items.length) * 100}%` }}
        />
      </div>

      <div className="flex flex-col">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => handleItemClick(item)}
            disabled={item.completed}
            className="flex items-center gap-3 -mx-3 px-3 py-2.5 rounded-lg text-left text-[13px] group
              hover:bg-grape/5 disabled:hover:bg-transparent disabled:cursor-default
              focus-visible:ring-2 focus-visible:ring-plum/50 focus-visible:outline-none transition-colors"
          >
            {item.completed ? (
              <CheckCircleSolid className="w-4.5 h-4.5 shrink-0 text-plum" />
            ) : (
              <CheckCircleIcon className="w-4.5 h-4.5 shrink-0 text-slate/40 group-hover:text-slate/60 transition-colors" />
            )}
            <span className={item.completed ? "text-slate line-through" : "text-ink group-hover:text-plum transition-colors"}>
              {item.label}
            </span>
          </button>
        ))}
      </div>

      {/* Escape hatch. The welcome screen has no composer, so without this a
          user who just wants to talk to Blot has nowhere to go. */}
      <button
        type="button"
        onClick={() => onLeaveWelcome?.()}
        className="mt-4 text-xs text-slate hover:text-ink transition-colors"
      >
        Go to chat
      </button>
    </motion.div>
  );
}
