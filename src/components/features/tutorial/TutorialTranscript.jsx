"use client";

import { useRef } from "react";
import { useTutorial } from "@/contexts/TutorialContext";
import { Confetti } from "@/components/ui";
import TutorialIntro from "./TutorialIntro";
import TutorialCompleteOverlay from "./TutorialCompleteOverlay";

/**
 * The scripted top of the Welcome tutorial chat: the intro.
 *
 * ⚠️ Derived, not persisted. None of this prose is written to chat_messages, so a
 * reload redraws it, a copy edit reaches accounts mid-tutorial, and the first
 * real turn carries none of it as context. Blot's answers to the tasks ARE real
 * messages (see choiceMessage), so they land below it in order.
 *
 * It renders above the real messages in the same scroll container, not as an
 * overlay.
 */
export default function TutorialTranscript() {
  const { enrolled, mode, isLoading, justUnlocked, finaleShown } = useTutorial();

  /**
   * Types only on the first look. Captured on the first settled render, not on
   * mount, because progress is an SWR read and is empty on the first frame.
   */
  const animateRef = useRef(null);
  if (animateRef.current === null && !isLoading) animateRef.current = !mode;

  if (!enrolled) return null;

  return (
    <div className="flex flex-col">
      {/* Outside every other gate: `justUnlocked` is set once, on finishing, so a
          slow write cannot eat the celebration. Portals to the body. */}
      {justUnlocked && <Confetti />}
      <div className="py-3">
        <TutorialIntro animate={Boolean(animateRef.current)} />
      </div>
      <TutorialCompleteOverlay show={finaleShown} />
    </div>
  );
}
