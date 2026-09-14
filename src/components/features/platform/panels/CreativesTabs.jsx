"use client";

import { useCallback } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import TutorialTabGlow from "@/components/features/tutorial/TutorialTabGlow";
import PlanTabs from "./PlanTabs";

/**
 * The Creatives panel's three tabs, and the one place that knows the third is a
 * different panel.
 *
 * ⚠️ Competitor ads is the `research` panel, not a tab inside `assets`. The Ad
 * Library has its own persistent mount, open-key reset and cache, and chat cards
 * deep-link to it. Selecting a tab opens the panel that owns it, and both panels
 * render this component so it behaves like one control.
 *
 * The panel id stays `assets`. Only the on-screen name is "Creatives".
 */
const TABS = [
  { id: "mine", label: "My creatives", panel: "assets", data: { tab: "mine" } },
  { id: "templates", label: "Ad templates", panel: "assets", data: { tab: "templates" } },
  // No data: a bare open preserves whatever the research panel was last showing,
  // which is what makes coming back to it feel like returning rather than
  // restarting. Its own inner state handles the rest.
  { id: "competitors", label: "Competitor ads", panel: "research" },
];

/**
 * The Creatives tab ids the `assets` panel itself owns. An unknown tab falls
 * back to "mine" (see CreativesPanel), so a stale link opens the library instead
 * of an empty panel.
 */
export const ASSETS_TAB_IDS = new Set(["mine", "templates"]);

export default function CreativesTabs({ active }) {
  const { openPanel } = useWorkspace();

  const onTabChange = useCallback((id) => {
    const tab = TABS.find((t) => t.id === id);
    if (tab) openPanel(tab.panel, tab.data);
  }, [openPanel]);

  // The walkthrough names these tabs, so each one can glow. TutorialTabGlow
  // renders nothing outside the Creatives step.
  const tabs = TABS.map((tab) => ({ ...tab, overlay: <TutorialTabGlow tab={tab.id} /> }));

  return <PlanTabs tabs={tabs} activeTab={active} onTabChange={onTabChange} />;
}
