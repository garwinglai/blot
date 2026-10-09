"use client";

import { useState } from "react";
import { CheckCircleIcon, MinusCircleIcon } from "@heroicons/react/24/solid";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { TUTORIAL_INTRO } from "@/lib/tutorial/tutorialScript";
import TypewriterLines from "./TypewriterLines";
import TutorialSpeaker from "./TutorialSpeaker";
import TutorialIntroCard from "./TutorialIntroCard";

/**
 * The first thing a new account sees: who Blot is, Connect Meta, the three
 * tasks (picking one starts the tutorial), and Skip.
 *
 * It types once, on the first visit. Once a choice is made it settles into one
 * line saying what was chosen, so the thread reads as a record on every reload.
 *
 * ⚠️ The card's task list and the strip above the chat box share a layoutId
 * (see TutorialIntroCard), so on picking a task the list moves down into place
 * rather than vanishing here and appearing there.
 */
export default function TutorialIntro({ animate }) {
  const { mode, signals } = useTutorial();
  const { triggerNewChat } = useWorkspace();
  const [typed, setTyped] = useState(!animate);
  const name = signals?.firstName || signals?.businessName;
  const lines = [
    name ? `Hi ${name}, I'm Blot.` : "Hi, I'm Blot.",
    ...TUTORIAL_INTRO.lines,
    ...(signals?.metaConnected ? [] : [TUTORIAL_INTRO.metaLine]),
  ];

  return (
    <TutorialSpeaker>
      <div className="flex flex-col gap-1.5 text-[15px] leading-relaxed text-ink">
        <TypewriterLines lines={lines} animate={animate && !mode} onDone={() => setTyped(true)} />
      </div>

      {mode === "tutorial" && <ChosenRow icon={CheckCircleIcon} tone="text-plum" text={TUTORIAL_INTRO.started} />}
      {mode === "skipped" && (
        <>
          <ChosenRow icon={MinusCircleIcon} tone="text-slate" text={TUTORIAL_INTRO.skipped} />
          {/* Skipping ends this thread's job, so the next step is a fresh one. */}
          <Button size="sm" icon={PlusIcon} onClick={triggerNewChat} className="mt-3">
            {TUTORIAL_INTRO.newChat}
          </Button>
        </>
      )}
      {!mode && typed && <TutorialIntroCard />}
    </TutorialSpeaker>
  );
}

function ChosenRow({ icon: Icon, tone, text }) {
  return (
    <p className="mt-3 flex items-center gap-2 text-[13px] text-slate">
      <Icon className={`h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" />
      {text}
    </p>
  );
}
