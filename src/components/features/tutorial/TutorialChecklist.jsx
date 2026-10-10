"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useTutorial } from "@/contexts/TutorialContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { CHECKLIST } from "@/lib/tutorial/tutorialSteps";
import { CHECKLIST_COPY } from "@/lib/tutorial/tutorialScript";
import { TASKS_LAYOUT_ID } from "./TutorialIntroCard";
import TutorialChecklistItem from "./TutorialChecklistItem";
import TutorialChecklistHeader from "./TutorialChecklistHeader";
import TutorialChecklistResume from "./TutorialChecklistResume";

const EASE = [0.25, 0.1, 0.25, 1];

/**
 * The tips list for someone who skipped the tutorial, floating top right.
 *
 * Each row opens the part of Blot it names and ticks on evidence (see CHECKLIST
 * in tutorialSteps), never on the click. "Hide for good" is stored on the
 * account, so it does not come back on another device. Resume tutorial shows
 * while a tutorial task is left (canResume).
 *
 * Mounted in the platform layout, inside WorkspaceProvider for openPanel.
 *
 * ⚠️ On Skip it arrives by flying, not appearing: it shares TASKS_LAYOUT_ID with
 * the intro card and the strip above the chat box, so whichever of them was on
 * screen moves up into this spot. Only one of the three is ever mounted.
 *
 * ⚠️ The list opens by animating its own height, never by the box's layout.
 * The height changes between renders, so the shared-layout box never sees a
 * size jump to scale (which would squash the text) and simply follows.
 */
export default function TutorialChecklist() {
  const { showChecklist, progress, signals, dismissChecklist, canResume, resumeTutorial } = useTutorial();
  const { openPanel, triggerNewChat } = useWorkspace();
  const [open, setOpen] = useState(true);

  const items = CHECKLIST.map((item) => ({ ...item, isDone: item.done(progress, signals || {}) }));
  const done = items.filter((i) => i.isDone).length;

  return (
    <AnimatePresence>
      {showChecklist && (
        <motion.aside
          layoutId={TASKS_LAYOUT_ID}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45, ease: EASE }}
          style={{ borderRadius: 12 }}
          aria-label={CHECKLIST_COPY.title}
          className="fixed right-4 top-3 z-40 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate/25 bg-raised shadow-lg"
        >
          <TutorialChecklistHeader
            open={open}
            onToggle={() => setOpen((o) => !o)}
            done={done}
            total={items.length}
            onHide={dismissChecklist}
          />
          <AnimatePresence initial={false}>
            {open && (
              <motion.ul
                key="items"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.3, ease: EASE }}
                className="overflow-hidden border-t border-slate/15"
              >
                {items.map((item) => (
                  <TutorialChecklistItem key={item.id} id={item.id} done={item.isDone} onOpen={item.action === "new_chat" ? triggerNewChat : () => openPanel(item.panel, item.data)} />
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
          {canResume && <TutorialChecklistResume onResume={resumeTutorial} />}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
