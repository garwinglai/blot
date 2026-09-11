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
 * ⚠️ IT IS A SECTION, NOT A PARAGRAPH, AND IT USED TO BE NEITHER. All three
 * answers stacked into one undifferentiated run of prose, so somebody who came
 * back for the second choice could not tell where the answer to it began. It now
 * opens the way every other thing Blot says opens — a rule, a heading with the
 * choice's own name, and the mark in the gutter. Owner's call 2026-09-10.
 *
 * ⚠️ IT TYPES, BECAUSE EVERYTHING ELSE IN THE TRANSCRIPT TYPES. Pressing a button
 * and having a screen of prose appear in one commit reads as a page jump; the
 * same words written out read as an answer. The reveal runs opening → list →
 * closing prose → the box, so the thing to act on arrives last rather than under
 * a paragraph still being written.
 *
 * ⚠️ ANYTHING PICKED BEFORE THIS MOUNT IS PASTED, NOT REPLAYED. Coming back to
 * the thread must not retype an answer already read. The caller decides; see
 * TutorialChoiceMessage.
 */
export default function TutorialChoiceSection({ task, guidance: g, left, animate }) {
  const [stage, setStage] = useState(animate ? "lines" : "done");

  /**
   * Keep the newest words in view as they are written.
   *
   * ⚠️ THE ANSWER IS TALLER THAN THE SPACE UNDER THE BUTTON THAT ASKED FOR IT.
   * Prose, a ranked list, a closing line and a box run past the fold from where
   * the dock sits, so without this the owner watched a section type itself out
   * below the edge of the screen. A sentinel at the foot of the section rather
   * than the transcript's, because this section is the thing being written.
   *
   * ⚠️ PARAGRAPH BY PARAGRAPH, NOT CHARACTER BY CHARACTER. TypewriterLines only
   * reports at a line boundary; a smooth scroll every 14ms is a shudder, and it
   * fights the reader's own wheel. See its onProgress note.
   *
   * ⚠️ IT ASKS THE PANEL RATHER THAN SCROLLING A SENTINEL INTO VIEW, and the
   * difference is the whole bug: `scrollIntoView({ block: "end" })` aims at the
   * bottom edge of the scroll container, which is exactly where the sticky
   * composer and its task dock sit. See followChat.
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
   * ⚠️ THE LIST HAS NO REVEAL OF ITS OWN TO FINISH, so the chain dead-ends on it.
   * A ranked list arrives whole — animating three numbered rows a character at a
   * time reads as a rendering fault — which means nothing reports that it is done
   * and the closing prose never arrives. Same gap TutorialStepBlock covers with
   * AdvanceOnMount; an effect here rather than a component, because there is one
   * list and it is already mounted by the time this runs.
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
        {/* ⚠️ THE CHOICE'S OWN WORDS, SO THE HEADING AND THE BUTTON MATCH. The
            owner pressed "Create an ad"; a section called anything else is a
            section they have to work out the provenance of. */}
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
