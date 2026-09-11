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
 * ⚠️ IT WAITS TO BE ASKED FOR. The gate comes off on the FIRST pick, so keying
 * this off `completed_at` the way it used to would congratulate somebody two
 * thirds of the way through a tour. Keying it off the third tick drops it on top
 * of whatever they were reading. The dock's "Complete" button is what sets it.
 * The caller decides; see TutorialTranscript.
 *
 * ⚠️ THE CELEBRATION IS NOT IN HERE. The confetti belongs to the unlock and the
 * overlay belongs to the completion, and both are mounted where nothing gates
 * them. Anything that delayed or briefly unmounted this component used to take
 * the celebration with it.
 *
 * ⚠️ IT TYPES, LIKE EVERY OTHER THING BLOT SAYS. It used to paste — seven
 * elements landing in one commit, which after a walkthrough where every sentence
 * wrote itself out reads as the animation having broken on the last screen.
 * Owner's call 2026-09-10.
 *
 * ⚠️ THE TIP IS THE LAST THING AND IT ASKS FOR A CLICK. Every other line here is
 * a summary. A tour that ends on a paragraph ends on nothing, so the final beat
 * is one more small thing to do, with the rail row glowing to meet it.
 */
export default function TutorialOutro() {
  const { triggerNewChat } = useWorkspace();
  /**
   * "lead" → "rest" → "tail". The opening line carries its own weight, so it is
   * its own beat rather than the first of four at one size.
   *
   * ⚠️ ALWAYS ANIMATED, AND IT NEEDS NO "WAS THIS ALREADY READ" RULE. `finaleShown`
   * is session state, so this only ever mounts in the seconds after the press —
   * there is no reload case where it would replay at somebody who has read it.
   */
  const [stage, setStage] = useState("lead");

  /**
   * Keep the newest line in view, paragraph by paragraph. The transcript's own
   * scroll is keyed on the step changing, which stopped happening several beats
   * ago. See the same note in TutorialChoiceSection.
   *
   * ⚠️ THE PANEL DOES THE SCROLLING. Aiming at the container's bottom edge puts
   * the words under the sticky composer, and a smooth one convinces the panel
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

        {/* ⚠️ THE BOX ARRIVES WHOLE AND THE BUTTON UNDER IT COMES WITH IT. A
            bordered card assembling itself letter by letter reads as a rendering
            fault, which is the same call TutorialBullets makes about list rows. */}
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

            {/* ⚠️ THE LAST BEAT IS A PRESS, NOT AN INSTRUCTION TO GO LOOKING. It
                said "try starting a new chat from the left menu", which asks for
                one more hunt at the end of a walkthrough whose whole job was
                showing people where things are. The rail row still glows to meet
                it, so both doors are open. */}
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
