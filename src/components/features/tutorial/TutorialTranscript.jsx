"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTutorial } from "@/contexts/TutorialContext";
import { followChat } from "@/lib/tutorial/followChat";
import { heldForMetaModal, visibleTranscriptIds } from "@/lib/tutorial/tutorialSteps";
import { Confetti } from "@/components/ui";
import TutorialStepBlock from "./TutorialStepBlock";
import TutorialSectionHeader from "./TutorialSectionHeader";
import TutorialCompleteOverlay from "./TutorialCompleteOverlay";

/**
 * The scripted half of the Welcome tutorial chat.
 *
 * ⚠️ Derived, not persisted. None of this prose is written to chat_messages;
 * the conversation row exists only to give the thread a name and a place for
 * real turns to land, and the scripted half is rebuilt from `revealed` on every
 * render. So a reload replays the same script, a copy edit reaches accounts
 * already mid-tutorial, and the first real turn carries none of this prose as
 * context.
 *
 * It renders above the real messages in the same scroll container, not as an
 * overlay, so the composer unlocks under a thread that is already there.
 */
export default function TutorialTranscript() {
  const { enrolled, revealed: all, stepId, isLoading, justUnlocked, metaModalOpen, finaleShown } =
    useTutorial();

  /**
   * ⚠️ The walkthrough stops talking while Meta's own dialogs are up. Connecting
   * flips `metaConnected` several clicks before the owner is finished, so the
   * question that follows would otherwise type itself out behind a backdrop.
   * See heldForMetaModal.
   */
  const revealed = heldForMetaModal(all, metaModalOpen);

  /**
   * How much of the script was already on screen when the owner arrived.
   * Steps before this index are pasted; everything after it is typed.
   *
   * ⚠️ Captured on the first settled render, not on mount. Progress is an SWR
   * read, so `revealed` is empty on the first frame, and capturing there would
   * retype the whole tour on a reload mid-tutorial.
   *
   * A lone first step is the exception and types anyway, since that means this
   * is the account's first ever look at Blot.
   */
  const pastedThroughRef = useRef(null);
  if (pastedThroughRef.current === null && !isLoading) {
    pastedThroughRef.current = revealed.length === 1 ? 0 : revealed.length;
  }
  const pastedThrough = pastedThroughRef.current ?? revealed.length;

  /**
   * Keep the newest step in view as the walkthrough advances.
   *
   * ⚠️ Keyed on the step, not on every render, so background job updates while
   * the owner is reading do not drag the page out from under them.
   */
  useEffect(() => {
    followChat();
  }, [stepId]);

  // Which blocks are still typing. See the queue note below.
  const [busy, setBusy] = useState({});
  const handleBusy = useCallback((id, isBusy) => {
    setBusy((prev) => (prev[id] === isBusy ? prev : { ...prev, [id]: isBusy }));
  }, []);

  if (!enrolled || !revealed.length) return null;

  // One step at a time, in order. See visibleTranscriptIds for why.
  const shown = visibleTranscriptIds(revealed, busy, pastedThrough);

  return (
    <div className="flex flex-col">
      {/* ⚠️ Outside every gate below. `justUnlocked` is session state set once on
          the locked-to-unlocked transition, so this must not wait on the
          transcript settling or a slow write can eat the celebration. Portals to
          the body, so its place in this tree does not matter. */}
      {justUnlocked && <Confetti />}
      {shown.map((id, i) => (
        <div key={id} className="flex flex-col">
          {/* A rule between steps. Blot speaks twice per step (send, then debrief),
              so without a break the debrief and the next step's opening read as
              one paragraph. Never above the first, which has nothing to separate
              from. */}
          {i > 0 && <hr className="my-4 border-0 border-t border-slate/15" />}
          {/* The chapter heading for what follows, when the block above closed a
              section. Renders nothing the rest of the time — see its `nextUp`
              note. Sits under the rule so the rule still belongs to the debrief
              it ends, and the heading opens what comes next. */}
          {i > 0 && <TutorialSectionHeader afterStepId={shown[i - 1]} />}
          <TutorialStepBlock
            stepId={id}
            animate={i >= pastedThrough}
            onBusyChange={handleBusy}
          />
        </div>
      ))}
      {/* The ending itself is a message row, not rendered here, since this
          transcript draws above every message. See lib/tutorial/choiceMessage.js.
          This overlay sits outside the settled gate like the confetti above, so
          it cannot be eaten by a slow render. */}
      <TutorialCompleteOverlay show={finaleShown} />
    </div>
  );
}
