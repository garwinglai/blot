"use client";

import { useEffect } from "react";
import { useTutorial } from "@/contexts/TutorialContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { stepKeyForPanel } from "@/lib/tutorial/tutorialSteps";

/**
 * Ticks a navigation step when its panel actually opens, whichever door was used.
 *
 * Watching `activePanel` counts the chat row, the rail row, deep links, and
 * browser Back alike. Marking the step inside one row would miss the others.
 *
 * ⚠️ It must live inside WorkspaceProvider, which is why it is a component and
 * not part of TutorialContext. The context sits above the workspace (applyPanel
 * asks it what is unlocked), so it cannot read activePanel. Mounted once in the
 * platform layout.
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
