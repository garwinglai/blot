"use client";

import { useCallback } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import TutorialTabGlow from "@/components/features/tutorial/TutorialTabGlow";
import PlanTabs from "./PlanTabs";

/**
 * The Creatives panel's three tabs — and the one place that knows the third of
 * them is a DIFFERENT PANEL.
 *
 * ⚠️ COMPETITOR ADS IS THE `research` PANEL, NOT A TAB INSIDE `assets`. The Ad
 * Library has its own persistent mount, its own open-key reset ("opening is a
 * fresh start"), its own per-conversation cache, and it is the target of every
 * deep link the chat's "View competitor ads" card has ever emitted. Nesting it
 * would have meant duplicating that machinery or breaking those links. So the tab
 * bar spans two panels instead: selecting a tab opens the panel that owns it, and
 * both panels render THIS component, so it looks and behaves like one control.
 *
 * ⚠️ THE PANEL ID STAYS `assets`. Only the name on screen is "Creatives" — the URL
 * (`?panel=assets`), the chat scope, and every existing link are untouched.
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
 * The Creatives tab ids the `assets` panel itself owns.
 *
 * ⚠️ AN UNKNOWN TAB FALLS BACK TO "mine" (see CreativesPanel), which is what makes
 * a stale `?panel=assets&tab=studio` link from the removed Creative Studio open the
 * library instead of an empty panel.
 */
export const ASSETS_TAB_IDS = new Set(["mine", "templates"]);

export default function CreativesTabs({ active }) {
  const { openPanel } = useWorkspace();

  const onTabChange = useCallback((id) => {
    const tab = TABS.find((t) => t.id === id);
    if (tab) openPanel(tab.panel, tab.data);
  }, [openPanel]);

  /**
   * ⚠️ THE WALKTHROUGH ASKS FOR THESE THREE TABS BY NAME, so the panel has to
   * point at them. The chat rows say "My creatives", "Ad templates" and
   * "Competitor ads" and the rail row glows, but the rail only gets the owner as
   * far as the panel — once they are inside it, three unmarked tabs is where the
   * instruction ran out. TutorialTabGlow renders nothing outside the Creatives
   * step, so this costs an ordinary visit nothing.
   */
  const tabs = TABS.map((tab) => ({ ...tab, overlay: <TutorialTabGlow tab={tab.id} /> }));

  return <PlanTabs tabs={tabs} activeTab={active} onTabChange={onTabChange} />;
}
