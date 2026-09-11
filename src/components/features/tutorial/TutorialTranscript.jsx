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
 * ⚠️ IT IS DERIVED, NOT PERSISTED, AND THAT IS THE WHOLE ARCHITECTURE. None of
 * this prose is written to chat_messages. The conversation row exists (so the
 * thread has a name, a place in history, and somewhere for the real turns to
 * land) but its scripted half is rebuilt from `revealed` on every render, the
 * same way /start rebuilds its conversation from a transcript of events. Three
 * things fall out of that:
 *
 *   - a reload replays exactly the same script, because it is a function of
 *     progress rather than of what happened to get written;
 *   - a copy edit reaches every account mid-tutorial instead of only new ones;
 *   - the first real turn does not carry two thousand tokens of onboarding
 *     prose into every request for the rest of the conversation's life.
 *
 * ⚠️ IT RENDERS ABOVE THE REAL MESSAGES, IN THE SAME SCROLL CONTAINER. Not an
 * overlay. The old welcome was `absolute inset-0` over the chat column, which is
 * why finishing it felt like leaving a screen rather than like a conversation
 * carrying on. Here the composer unlocks underneath a thread that is already
 * there and Blot's next line simply appears below this.
 */
export default function TutorialTranscript() {
  const { enrolled, revealed: all, stepId, isLoading, justUnlocked, metaModalOpen, finaleShown } =
    useTutorial();

  /**
   * ⚠️ THE WALKTHROUGH STOPS TALKING WHILE META'S OWN DIALOGS ARE UP. Connecting
   * flips `metaConnected` several clicks before the owner is finished, so the
   * three-way question that follows used to type itself out behind a backdrop.
   * See heldForMetaModal.
   */
  const revealed = heldForMetaModal(all, metaModalOpen);

  /**
   * How much of the script was already on screen when the owner arrived.
   * Steps before this index are pasted; everything after it is typed.
   *
   * ⚠️ CAPTURED ON THE FIRST SETTLED RENDER, NOT ON MOUNT. Progress is an SWR
   * read, so `revealed` is EMPTY on the first frame — capturing there would make
   * every step look new and retype the whole tour to someone reloading at step
   * six before they could touch anything.
   *
   * ⚠️ A LONE FIRST STEP IS THE EXCEPTION AND TYPES ANYWAY. Nothing done yet
   * means this is the account's first ever look at Blot, and the introduction
   * writing itself out is the one moment in the tutorial where the theatre is the
   * content. The cost of the rule is that reloading before acting retypes three
   * paragraphs, which is two seconds and no lost work.
   */
  const pastedThroughRef = useRef(null);
  if (pastedThroughRef.current === null && !isLoading) {
    pastedThroughRef.current = revealed.length === 1 ? 0 : revealed.length;
  }
  const pastedThrough = pastedThroughRef.current ?? revealed.length;

  /**
   * Keep the newest step in view as the walkthrough advances.
   *
   * ⚠️ KEYED ON THE STEP, NOT ON EVERY RENDER. The jobs above the composer tick
   * over while the owner is reading, and scrolling on each of those would drag
   * the page out from under them mid-sentence.
   *
   * ⚠️ THROUGH THE PANEL, NOT THROUGH A SENTINEL. `block: "end"` lands on the
   * scroll container's bottom edge, which is where the sticky composer lives —
   * so the new step arrived underneath it. See followChat.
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
      {/* ⚠️ OUTSIDE EVERY GATE BELOW, ON PURPOSE. `justUnlocked` is session state
          set on the locked-to-unlocked transition and never again, so this plays
          once and only once. It used to live inside TutorialOutro, which waits
          for `completed_at` and for the transcript to stop typing — so a slow
          write or a moment's unmount ate the one celebration in onboarding. It
          portals to the body anyway, so where it sits in this tree is free. */}
      {justUnlocked && <Confetti />}
      {shown.map((id, i) => (
        <div key={id} className="flex flex-col">
          {/* ⚠️ A RULE BETWEEN STEPS, BECAUSE THE DEBRIEF MADE THE SEAM AMBIGUOUS.
              Blot now speaks twice per step — once to send you somewhere, once
              about what you found — so without a break the debrief of one step
              and the opening of the next read as one long paragraph. Never above
              the first, which has nothing to separate from. */}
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
      {/* ⚠️ THE ENDING IS NOT HERE ANY MORE, AND THAT IS THE FIX. It rendered
          below this transcript, which draws ABOVE every message — so pressing
          "Complete" after a real conversation wrote the congratulations at the
          TOP of the thread, out of sight, and the button looked dead. It is a
          message row now, like the answers to the three choices. Owner's report
          2026-09-10. See lib/tutorial/choiceMessage.js. */}
      {/* ⚠️ OUTSIDE THE SETTLED GATE, like the confetti above and for the same
          reason: a celebration that waits for a typewriter can be eaten by a slow
          render. It shows itself once and leaves. It belongs to the button rather
          than to the third tick, so the congratulations and the banner are one
          moment the owner chose rather than two that interrupt. */}
      <TutorialCompleteOverlay show={finaleShown} />
    </div>
  );
}
