"use client";

import { useEffect, useRef, useState } from "react";
import { Modal, Button } from "@/components/ui";
import { DEMO_STAGES, DEMO_TITLE, nextDemoStage } from "@/lib/tutorial/demoScript";
import DemoStage from "./DemoStage";

/**
 * What copying a template actually looks like, played once.
 *
 * ⚠️ IT EXISTS BECAUSE THE COMPOSER IS LOCKED AT THIS POINT IN THE WALKTHROUGH.
 * The Ad templates step tells the owner this is the fastest way to a good ad, and
 * every card says "Copy this template" — so they click one, and the product
 * refused with a notice explaining that chat opens later. The most persuasive
 * thing in the panel was a dead end. Showing them the flow costs nothing and is
 * the whole argument for the feature. Owner's call 2026-09-10.
 *
 * ⚠️ SCRIPTED, NOT LIVE. It spends nothing and cannot fail. See demoScript.js for
 * why that was the call and what it must never pretend to be.
 *
 * ⚠️ IT PLAYS ONCE AND STOPS ON THE RESULT. A loop would restart under somebody
 * still looking at the finished ad, which reads as a glitch. The Done button is
 * the only way out, and it is present from the first frame rather than arriving
 * with the last stage: somebody who has seen it before must not be held through
 * eight seconds of animation to get back to the panel.
 */
export default function TemplateDemoModal({ isOpen, onClose }) {
  const [stageId, setStageId] = useState(DEMO_STAGES[0].id);
  const [typed, setTyped] = useState("");
  const stage = DEMO_STAGES.find((s) => s.id === stageId) || DEMO_STAGES[0];

  // Rewind whenever it opens, so a second viewing is a viewing rather than a
  // freeze-frame of the end of the first.
  useEffect(() => {
    if (!isOpen) return;
    setStageId(DEMO_STAGES[0].id);
    setTyped("");
  }, [isOpen]);

  /**
   * ⚠️ ONE TIMER PER STAGE, CLEARED ON EVERY CHANGE. Chaining these as nested
   * callbacks is what makes a choreography impossible to interrupt: closing the
   * modal mid-run would leave three pending timeouts writing state into an
   * unmounted tree. Each stage schedules exactly the next one.
   */
  useEffect(() => {
    if (!isOpen || !stage.ms) return undefined;
    const id = setTimeout(() => {
      const next = nextDemoStage(stage.id);
      if (next) setStageId(next);
    }, stage.ms);
    return () => clearTimeout(id);
  }, [isOpen, stage]);

  /**
   * The typing stage, a character at a time.
   *
   * ⚠️ THE INTERVAL IS DERIVED FROM THE STAGE'S OWN DURATION, so the sentence
   * always finishes exactly as the stage ends. Hard-coding a per-character delay
   * meant editing the copy silently either truncated the line or left the cursor
   * blinking at a finished sentence for a second and a half.
   */
  const typingRef = useRef(null);
  useEffect(() => {
    if (!isOpen || !stage.types) return undefined;
    const text = stage.types;
    const per = Math.max(12, Math.floor(stage.ms / (text.length + 1)));
    let at = 0;
    typingRef.current = setInterval(() => {
      at += 1;
      setTyped(text.slice(0, at));
      if (at >= text.length) clearInterval(typingRef.current);
    }, per);
    return () => clearInterval(typingRef.current);
  }, [isOpen, stage]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={DEMO_TITLE}
      maxWidth="max-w-2xl"
      showCloseButton
      footer={
        <div className="flex justify-end">
          <Button onClick={onClose}>Done</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <DemoStage stage={stage} typed={typed} />
        {/* ⚠️ THE CAPTION IS THE POINT AND THE ANIMATION IS THE ILLUSTRATION, not
            the other way round. Somebody who looks away for two seconds still
            gets the step in words. Fixed height so the frame does not jump as the
            sentences change length. */}
        <p className="min-h-[36px] text-[13px] leading-relaxed text-slate">{stage.caption}</p>
      </div>
    </Modal>
  );
}
