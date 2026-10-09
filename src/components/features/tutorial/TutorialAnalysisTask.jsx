"use client";

import { useState } from "react";
import { CheckCircleIcon, MinusCircleIcon } from "@heroicons/react/24/solid";
import { Button } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { ANALYSIS_TASK, TUTORIAL_INTRO } from "@/lib/tutorial/tutorialScript";
import TypewriterLines from "./TypewriterLines";
import TutorialSpeaker from "./TutorialSpeaker";
import TutorialConnectCard from "./TutorialConnectCard";
import AnalysisCampaignPicker from "./AnalysisCampaignPicker";

const META_CARD = {
  label: TUTORIAL_INTRO.connect,
  doneLabel: TUTORIAL_INTRO.connected,
  feature: "integrations",
  skipLabel: ANALYSIS_TASK.skip,
};

/**
 * The analysis task, walked live in the thread:
 *
 *   no Meta      → connect it here (the skip appears only once a connect was
 *                  tried and did not land, see TutorialConnectCard)
 *   no campaigns → say so, and offer to skip the task
 *   campaigns    → pick one and the analysis runs (AnalysisCampaignPicker)
 *   done         → a done line; the next message (analysis_done) carries the
 *                  report link and the morning check
 */
export default function TutorialAnalysisTask({ animate }) {
  const { signals, tasksDone, tasksSkipped, skipTask } = useTutorial();
  const [typed, setTyped] = useState(!animate);
  const campaigns = signals?.metaCampaigns || [];
  const skip = () => skipTask("analysis");

  let body;
  if (tasksDone?.analysis) body = <DoneLine icon={CheckCircleIcon} tone="text-plum" text={ANALYSIS_TASK.done} />;
  else if (tasksSkipped?.analysis) body = <DoneLine icon={MinusCircleIcon} tone="text-slate" text={ANALYSIS_TASK.skipped} />;
  else if (!signals?.metaConnected) {
    body = (
      <>
        <p className="text-[14px] text-ink">{ANALYSIS_TASK.needMeta}</p>
        <TutorialConnectCard card={META_CARD} onSkip={skip} />
      </>
    );
  } else if (!campaigns.length) {
    body = (
      <>
        <p className="text-[14px] text-ink">{ANALYSIS_TASK.noCampaigns}</p>
        <Button size="sm" variant="outline" className="mt-2" onClick={skip}>{ANALYSIS_TASK.skip}</Button>
      </>
    );
  } else body = <AnalysisCampaignPicker campaigns={campaigns} />;

  return (
    <TutorialSpeaker>
      <div className="flex flex-col gap-1.5 text-[15px] leading-relaxed text-ink">
        <TypewriterLines lines={[ANALYSIS_TASK.intro]} animate={animate} onDone={() => setTyped(true)} />
      </div>
      {typed && <div className="mt-3">{body}</div>}
    </TutorialSpeaker>
  );
}

function DoneLine({ icon: Icon, tone, text }) {
  return (
    <p className="flex items-center gap-2 text-[13px] text-slate">
      <Icon className={`h-4 w-4 ${tone}`} aria-hidden="true" />
      {text}
    </p>
  );
}
