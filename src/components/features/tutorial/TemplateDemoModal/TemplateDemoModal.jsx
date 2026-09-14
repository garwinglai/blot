"use client";

import { useEffect, useRef, useState } from "react";
import { Modal, Button } from "@/components/ui";
import { DEMO_STAGES, DEMO_TITLE, nextDemoStage } from "@/lib/tutorial/demoScript";
import DemoStage from "./DemoStage";

/**
 * What copying a template actually looks like, played once.
 *
 * It exists because the composer is locked at this point in the walkthrough:
 * the Ad templates step tells the owner "Copy this template" is the fastest
 * way to a good ad, and clicking one would otherwise hit a notice that chat
 * opens later. Showing the flow instead costs nothing and makes the same
 * argument.
 *
 * Scripted, not live: it spends nothing and cannot fail. See demoScript.js.
 *
 * It plays once and stops on the result. A loop would restart under somebody
 * still looking at the finished ad. The Done button is present from the
 * first frame, not just the last stage, so somebody who has seen it before
 * is not held through the whole animation to get back to the panel.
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
   * One timer per stage, cleared on every change: nested callbacks would
   * leave pending timeouts writing state into an unmounted tree if the modal
   * closes mid-run. Each stage schedules exactly the next one.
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
   * The interval is derived from the stage's own duration, so the sentence
   * always finishes exactly as the stage ends. A hard-coded per-character
   * delay would drift from the stage duration whenever the copy changes.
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
        {/* The caption is the point, the animation is the illustration:
            somebody who looks away for two seconds still gets the step in
            words. Fixed height so the frame does not jump as sentences
            change length. */}
        <p className="min-h-[36px] text-[13px] leading-relaxed text-slate">{stage.caption}</p>
      </div>
    </Modal>
  );
}
