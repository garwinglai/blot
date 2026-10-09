"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { BRAND_KIT_CTA } from "@/lib/tutorial/tutorialScript";
import TypewriterLines from "./TypewriterLines";
import TutorialSpeaker from "./TutorialSpeaker";
import AutoAgentOffer from "./AutoAgentOffer";

/**
 * What Blot says once a task's result lands (TUTORIAL_BEATS): what just opened,
 * then the Brand Kit or the morning check, in full the first time and as one
 * line after that.
 *
 * It is its own message, written when the result arrives, so it reads below the
 * ad or campaign it is about rather than above it.
 */
export default function TutorialBeat({ beat, animate }) {
  const { openPanel } = useWorkspace();
  const [typed, setTyped] = useState(!animate);
  const lines = [...beat.lines, ...(beat.brandKit || []), ...(beat.autoAgent || [])];

  return (
    <TutorialSpeaker>
      <div className="flex flex-col gap-1.5 text-[15px] leading-relaxed text-ink">
        <TypewriterLines lines={lines} animate={animate} onDone={() => setTyped(true)} />
      </div>
      {typed && beat.autoAgent && <AutoAgentOffer />}
      {typed && beat.brandKit && (
        <div className="mt-3">
          <Button size="sm" variant="outline" onClick={() => openPanel("brandkit")}>
            {BRAND_KIT_CTA}
          </Button>
        </div>
      )}
    </TutorialSpeaker>
  );
}
