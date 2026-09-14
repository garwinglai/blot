"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import PlanTabs from "../PlanTabs";
import CreativesTabs from "../CreativesTabs";
import { AD_LIBRARY_DEFAULTS } from "@/lib/ads/research/adLibraryFilters";
import AdLibraryFilters from "./AdLibraryFilters";
import BlotResearchTab from "./BlotResearchTab";
import AdLibraryTab from "./AdLibraryTab";
import { COMPETITOR_RESEARCH_ENABLED } from "@/lib/ads/research/competitorResearchEnabled";

/**
 * Competitor ads: two tabs over one question, "who else is advertising this".
 *
 * This is its own panel, opened as the third tab of the Creatives panel, which is
 * why the header below is CreativesTabs. See panels/CreativesTabs.jsx.
 *
 * Blot's Research is the deep read: a competitive set, how each rival buys, and
 * what a media buyer should take from it. The Ad Library is Meta's own public
 * keyword search, driven by hand. That ordering is why Blot's Research is the
 * first tab.
 *
 * ⚠️ Both tabs stay mounted. Unmounting the inactive one would throw away the Ad
 * Library's loaded pages and per-conversation cache, and a research run in flight.
 */
/**
 * Blot's Research is behind a kill switch, see competitorResearchEnabled.js. The
 * tab is filtered out and TAB_IDS follows, so a stale `?tab=research` deep link
 * falls through to the Ad Library instead of rendering an empty panel.
 */
const TABS = [
  ...(COMPETITOR_RESEARCH_ENABLED ? [{ id: "research", label: "Blot's Research" }] : []),
  { id: "library", label: "Ad Library" },
];

const TAB_IDS = new Set(TABS.map((t) => t.id));

/**
 * Blot's Research is the default when enabled, because the signup analysis is
 * claimed in as the owner's first run. The chat card names its own tab, so ad
 * results are unaffected by this.
 */
const DEFAULT_TAB = COMPETITOR_RESEARCH_ENABLED ? "research" : "library";

export default function ResearchPanel() {
  const { panelData, openPanel, activePanel, viewReplay } = useWorkspace();

  // The Ad Library's filters live here because the Country control renders in
  // the panel's top row, beside the close X.
  const [libraryFilters, setLibraryFilters] = useState(AD_LIBRARY_DEFAULTS);

  /**
   * openKey steps every time the panel is opened. Opening is a fresh start: both
   * tabs reset to their entry screen on it.
   *
   * ⚠️ It watches activePanel, not openTick. Persistent panels stay mounted with
   * display toggled, so there is no mount to hook, and openTick bumps on a tab
   * switch but not on a plain sidebar open.
   *
   * openWasReplay says whether the open was a back/forward step. The tab restores
   * the grid in its own effect before this parent effect bumps openKey, so the
   * reset must skip a replay or it wipes what the step put back.
   *
   * ⚠️ Decided here, not in the tab, because only this component knows what an
   * arrival is. Comparing the replay seq against the one banked at the last
   * arrival cannot mistake an in-panel step for the cause of a later open.
   */
  const [openKey, setOpenKey] = useState(0);
  const [openWasReplay, setOpenWasReplay] = useState(false);
  const wasActive = useRef(false);
  const replaySeqRef = useRef(viewReplay?.seq ?? 0);
  useEffect(() => {
    const active = activePanel === "research";
    const seq = viewReplay?.seq ?? 0;
    if (active && !wasActive.current) {
      setOpenWasReplay(seq !== replaySeqRef.current);
      setOpenKey((k) => k + 1);
    }
    replaySeqRef.current = seq;
    wasActive.current = active;
  }, [activePanel, viewReplay]);

  /**
   * ⚠️ The tab lives in `panelData.tab`, a real URL param shared with the campaign
   * detail page. syncUrl never clears it, so a stale `tab=creatives` can arrive
   * here. Validating against our own ids keeps that from rendering nothing.
   */
  const activeTab = TAB_IDS.has(panelData?.tab) ? panelData.tab : DEFAULT_TAB;

  /**
   * ⚠️ Only the tab is written back. Carrying `ads`/`searchTerm` through would
   * re-fire the Ad Library's seed effect (openPanel bumps openTick) and discard
   * every page loaded since the chat card's original payload.
   */
  const selectTab = useCallback((tab) => {
    openPanel("research", { tab });
  }, [openPanel]);

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      {/* pr-9 keeps the row, and the filters at its end, clear of the panel's
          close X (absolute top-3 right-3). */}
      <div className="mb-3 flex items-center gap-2 pl-1 pr-9">
        <div className="min-w-0 flex-1">
          <CreativesTabs active="competitors" />
        </div>
        {/* Only on the tab they belong to. On Blot's Research they would be
            filters over nothing. */}
        {activeTab === "library" && (
          <AdLibraryFilters value={libraryFilters} onChange={setLibraryFilters} />
        )}
      </div>

      {/* Only when there are two tabs. With Blot's Research switched off there is
          one, and a tab bar of one answers nothing. */}
      {TABS.length > 1 && (
        <div className="mb-3 pl-1">
          <PlanTabs tabs={TABS} activeTab={activeTab} onTabChange={selectTab} />
        </div>
      )}

      <div className="flex-1 min-h-0">
        {/* ⚠️ Not mounted at all when off. Rendering it hidden would still let
            BlotResearchTab's hooks fetch run history. */}
        {COMPETITOR_RESEARCH_ENABLED && (
          <div className={activeTab === "research" ? "h-full min-h-0" : "hidden"}>
            <BlotResearchTab openKey={openKey} />
          </div>
        )}
        <div className={activeTab === "library" ? "h-full min-h-0" : "hidden"}>
          {/* The tab writes filters back because its toolbar owns Active status. */}
          <AdLibraryTab
            openKey={openKey}
            openWasReplay={openWasReplay}
            filters={libraryFilters}
            onFiltersChange={setLibraryFilters}
          />
        </div>
      </div>
    </div>
  );
}
