"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { BRAND_KIT_CTA, CAMPAIGN_BEAT } from "@/lib/tutorial/tutorialScript";
import TypewriterLines from "./TypewriterLines";
import TutorialSpeaker from "./TutorialSpeaker";
import IntroMetaButton from "./IntroMetaButton";

/**
 * Was this topic introduced BEFORE the campaign message was posted? Then this is
 * its second mention and it gets the short version. sayBeat stamps `campaign_said`
 * first and the topics after it, so a first mention always reads as full.
 */
export function soft(progress, key) {
  const at = Date.parse(progress?.introduced?.[key] || "");
  const said = Date.parse(progress?.done?.campaign_said || "");
  return !Number.isNaN(at) && !Number.isNaN(said) && at < said;
}

/**
 * Once the draft is built: the draft, the morning check (already created, paused
 * until launch, by createDefaultAgent), the Brand Kit, and Meta. Meta is live
 * state, not a snapshot: it says "connected" the moment it is.
 */
export default function CampaignBeat({ animate }) {
  const { progress, signals } = useTutorial();
  const { openPanel } = useWorkspace();
  const [typed, setTyped] = useState(!animate);
  const connected = Boolean(signals?.metaConnected);
  const lines = [
    ...CAMPAIGN_BEAT.lines,
    soft(progress, "auto_agent") ? CAMPAIGN_BEAT.agent.soft : CAMPAIGN_BEAT.agent.full,
    soft(progress, "brandkit") ? CAMPAIGN_BEAT.brandKit.soft : CAMPAIGN_BEAT.brandKit.full,
    connected ? CAMPAIGN_BEAT.meta.connected : CAMPAIGN_BEAT.meta.full,
  ];

  return (
    <TutorialSpeaker>
      <div className="flex flex-col gap-1.5 text-[15px] leading-relaxed text-ink">
        <TypewriterLines lines={lines} animate={animate} onDone={() => setTyped(true)} />
      </div>
      {typed && (
        <div className="mt-3 flex flex-wrap items-start gap-2">
          <Button size="sm" onClick={() => openPanel("campaigns")}>{CAMPAIGN_BEAT.open}</Button>
          <Button size="sm" variant="outline" onClick={() => openPanel("brandkit")}>{BRAND_KIT_CTA}</Button>
          {!connected && <IntroMetaButton />}
        </div>
      )}
    </TutorialSpeaker>
  );
}
