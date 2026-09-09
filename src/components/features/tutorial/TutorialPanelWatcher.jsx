"use client";

import { useEffect } from "react";
import { useTutorial } from "@/contexts/TutorialContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { stepKeyForPanel } from "@/lib/tutorial/tutorialSteps";

/**
 * Ticks a navigation step when its panel actually opens, whichever door was used.
 *
 * ⚠️ THIS EXISTS BECAUSE THERE ARE TWO DOORS AND ONLY ONE OF THEM WAS COUNTING.
 * Every navigation step in the tutorial ("open Brand", "open Products", the
 * three Creatives tabs) can be done from the row in the chat OR from the row in
 * the rail — and the rail is the one the walkthrough just spent a step teaching.
 * Marking the step inside the chat row meant using the rail did nothing, so the
 * owner would follow the instruction, watch the panel open, and find the
 * tutorial still asking. Watching `activePanel` covers both doors, plus the deep
 * links and browser Back that neither row knows about.
 *
 * ⚠️ IT MUST LIVE INSIDE WorkspaceProvider, WHICH IS WHY IT IS A COMPONENT AND
 * NOT PART OF TutorialContext. The context sits ABOVE the workspace (applyPanel
 * has to be able to ask it what is unlocked), so it cannot read activePanel.
 * Rendering nothing, one effect, mounted once in the platform layout.
 */
export default function TutorialPanelWatcher() {
  const { active, progress, markDone } = useTutorial();
  const { activePanel, panelData } = useWorkspace();

  useEffect(() => {
    if (!active || !activePanel) return;
    const key = stepKeyForPanel(activePanel, panelData);
    // markDone is a no-op for a key already recorded, but checking here keeps
    // this from re-running a write on every panelData change.
    if (key && !progress?.done?.[key]) markDone(key);
  }, [active, activePanel, panelData, progress, markDone]);

  return null;
}
