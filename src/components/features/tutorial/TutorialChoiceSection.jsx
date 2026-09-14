"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { CHOICE_CLOSING } from "@/lib/tutorial/tutorialScript";
import { followChat } from "@/lib/tutorial/followChat";
import { nextRevealStage } from "@/lib/tutorial/tutorialSteps";
import TutorialRankedList from "./TutorialRankedList";
import TutorialSpeaker from "./TutorialSpeaker";
import TutorialTryThis from "./TutorialTryThis";
import TypewriterLines from "./TypewriterLines";

const LINE = "mb-2.5 text-[15px] leading-relaxed text-ink last:mb-0";

/**
 * Blot's answer to one picked choice, as its own section of the conversation.
 *
 * It is a section, not a paragraph: it opens the way every other thing Blot
 * says opens, a rule, a heading with the choice's own name, and the mark in
 * the gutter, so somebody coming back for a second choice can tell where its
 * answer begins.
 *
 * It types, because everything else in the transcript types: the reveal runs
 * opening then list then closing prose then the box, so the thing to act on
 * arrives last rather than under a paragraph still being written.
 *
 * Anything picked before this mount is pasted, not replayed. Coming back to
 * the thread must not retype an answer already read. The caller decides; see
 * TutorialChoiceMessage.
 */
export default function TutorialChoiceSection({ task, guidance: g, left, animate }) {
  const [stage, setStage] = useState(animate ? "lines" : "done");

  /**
   * Keep the newest words in view as they are written.
   *
   * The answer is taller than the space under the button that asked for it:
   * prose, a ranked list, a closing line and a box run past the fold, so
   * without this the owner watches a section type itself out below the edge
   * of the screen. A sentinel at the foot of the section, not the
   * transcript's, since this section is the thing being written.
   *
   * Paragraph by paragraph, not character by character: TypewriterLines
   * only reports at a line boundary, since a smooth scroll on every
   * character is a shudder that fights the reader's own wheel.
   *
   * It asks the panel rather than scrolling a sentinel into view:
   * `scrollIntoView({ block: "end" })` aims at the bottom edge of the
   * scroll container, exactly where the sticky composer and its task dock
   * sit. See followChat.
   */
  const follow = useCallback(followChat, []);

  const opening = g.opening || [];
  const tail = [
    ...(g.after || []),
    `${CHOICE_CLOSING.lead} ${CHOICE_CLOSING.remaining(left)}`,
  ];
  const hasList = Boolean(g.ranked?.length);
  const advance = (from) => setStage(nextRevealStage(from, { hasList, hasTail: true }));

  /**
   * The list has no reveal of its own to finish, so the chain would
   * dead-end on it: a ranked list arrives whole, and nothing would report
   * done to advance to the closing prose without this effect.
   */
  useEffect(() => {
    if (stage === "bullets") setStage("tail");
  }, [stage]);

  const showList = stage !== "lines";
  const showTail = stage === "tail" || stage === "done";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.25, 0.1, 0.25, 1] }}
    >
      <hr className="my-4 border-0 border-t border-slate/15" />
      <TutorialSpeaker>
        {/* The choice's own words, so the heading and the button match. */}
        <h3 className="mb-2.5 text-[17px] font-semibold leading-tight text-ink">
          {task.choice}
        </h3>

        <TypewriterLines
          lines={opening}
          animate={animate}
          onDone={() => advance("lines")}
          onProgress={follow}
          className={LINE}
        />

        {showList && g.ranked?.length > 0 && <TutorialRankedList items={g.ranked} />}

        {showTail && (
          <TypewriterLines
            lines={tail}
            animate={animate}
            onDone={() => advance("tail")}
            onProgress={follow}
            className={`mt-2.5 ${LINE}`}
          />
        )}

        {/* Last, and only once Blot has stopped talking. A box telling somebody to
            go and type something, under a sentence still being written, is a
            button offered before the question. */}
        {stage === "done" && <TutorialTryThis lines={g.tryThis} prompt={task.prompt} promptNote={task.promptNote} />}
      </TutorialSpeaker>
    </motion.div>
  );
}
