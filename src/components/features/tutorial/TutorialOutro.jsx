"use client";

import { useCallback, useState } from "react";
import { motion } from "motion/react";
import { LightBulbIcon, PlusIcon } from "@heroicons/react/24/outline";
import { TUTORIAL_FINALE } from "@/lib/tutorial/tutorialScript";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { followChat } from "@/lib/tutorial/followChat";
import TutorialSpeaker from "./TutorialSpeaker";
import TypewriterLines from "./TypewriterLines";

const LINE = "mb-2.5 text-[15px] leading-relaxed text-ink";

/**
 * What Blot says once the owner asks for the ending.
 *
 * ⚠️ It shows only after the dock's "Complete" button is pressed. The gate lifts
 * on the first pick, so keying this off `completed_at` would congratulate the
 * owner mid-tour. The caller decides, see TutorialChoiceMessage.
 *
 * ⚠️ Keep the confetti and the completion overlay out of this component. They
 * mount where nothing gates them, so a delayed or unmounted outro cannot take
 * the celebration with it.
 *
 * It types like everything else Blot says, and ends on a tip and a button.
 */
export default function TutorialOutro() {
  const { triggerNewChat } = useWorkspace();
  /** "lead" → "rest" → "tail". The opening line is its own beat. */
  const [stage, setStage] = useState("lead");

  /**
   * Keep the newest line in view as it types.
   *
   * ⚠️ The panel does the scrolling. Aiming at this container's bottom edge puts
   * the words under the sticky composer, and a smooth scroll convinces the panel
   * the reader has scrolled away. See followChat.
   */
  const follow = useCallback(followChat, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.25, 0.1, 0.25, 1] }}
      className="relative py-2"
    >
      <TutorialSpeaker>
        <TypewriterLines
          lines={[TUTORIAL_FINALE.lines[0]]}
          animate
          onDone={() => setStage("rest")}
          onProgress={follow}
          className={`${LINE} font-medium`}
        />

        {stage !== "lead" && (
          <TypewriterLines
            lines={TUTORIAL_FINALE.lines.slice(1)}
            animate
            onDone={() => setStage("tail")}
            onProgress={follow}
            className={LINE}
          />
        )}

        {/* The box and the button arrive whole. A bordered card typing itself out
            reads as a rendering fault, same as TutorialBullets' list rows. */}
        {stage === "tail" && (
          <>
            <div className="mt-3 rounded-xl border border-slate/20 bg-raised p-3.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate">
                <LightBulbIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {TUTORIAL_FINALE.tipTitle}
              </p>
              {/* One line each, marked, because the heading says "tips" plural and
                  a run-on paragraph of two is the version that reads as one. */}
              <ul className="mt-2 flex flex-col gap-1.5">
                {TUTORIAL_FINALE.tips.map((tip) => (
                  <li key={tip} className="flex gap-2 text-[14px] leading-relaxed text-ink">
                    <span aria-hidden="true" className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-slate" />
                    <span className="min-w-0">{tip}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* The last beat is a button, not an instruction to go looking. The
                rail's new chat row also glows, so both doors are open. */}
            <button
              type="button"
              onClick={triggerNewChat}
              className="group mt-3 flex w-full items-center gap-3 rounded-xl border border-plum/30
                bg-raised p-3.5 text-left transition-colors hover:border-plum/60"
            >
              <PlusIcon className="h-4 w-4 shrink-0 text-plum" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium text-ink">
                  {TUTORIAL_FINALE.cta.label}
                </span>
                <span className="block text-[12px] leading-snug text-slate">
                  {TUTORIAL_FINALE.cta.body}
                </span>
              </span>
            </button>
          </>
        )}
      </TutorialSpeaker>
    </motion.div>
  );
}
