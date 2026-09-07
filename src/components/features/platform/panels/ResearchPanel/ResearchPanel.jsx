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
 * ⚠️ IT IS A TAB OF CREATIVES NOW, AND STILL ITS OWN PANEL. The rail no longer has
 * a Research row; this opens as the third tab of the Creatives panel, which is why
 * the header below is CreativesTabs rather than a "Research" heading. Everything
 * else about the panel — the id, the persistent mount, the open key, the deep
 * links — is untouched. See panels/CreativesTabs.jsx.
 *
 * Blot's Research is the deep read — a competitive set, how each rival buys, and
 * what a media buyer should take from it. The Ad Library is the keyword search:
 * Meta's own public tool, driven by hand. The second is a convenience the owner
 * could get for free in another window; the first is the reason to be here. That
 * ordering is why Blot's Research is the first tab.
 *
 * ⚠️ BOTH TABS STAY MOUNTED. Conditionally rendering the inactive one would throw
 * away everything the Ad Library holds in local state — the loaded page, the
 * pages appended by "Load more", and the per-conversation cache that makes going
 * back to an earlier chat instant. A tab switch is a change of view, not a reason
 * to refetch, and once a research run can be in flight the cost of unmounting
 * stops being a refetch and starts being lost work.
 */
/**
 * ⚠️ BLOT'S RESEARCH IS BEHIND A KILL SWITCH — see competitorResearchEnabled.js.
 * Its retrieval is not good enough to show anyone yet. The tab is filtered out
 * rather than deleted, and TAB_IDS follows, so a stale `?tab=research` deep link
 * falls through the validation below to the Ad Library instead of rendering an
 * empty panel.
 */
const TABS = [
  ...(COMPETITOR_RESEARCH_ENABLED ? [{ id: "research", label: "Blot's Research" }] : []),
  { id: "library", label: "Ad Library" },
];

const TAB_IDS = new Set(TABS.map((t) => t.id));

/**
 * ⚠️ BLOT'S RESEARCH IS THE DEFAULT NOW THAT IT HAS SOMETHING TO SAY. It opened
 * on the Ad Library while the other tab was a placeholder; since the claim
 * writes the signup analysis in as run #1, an owner arriving from onboarding
 * lands on a real report about their own market instead of on an empty keyword
 * box. An owner with no runs gets the empty state, one click from the library.
 *
 * The chat card names its own tab, so ad results are unaffected by this.
 */
const DEFAULT_TAB = COMPETITOR_RESEARCH_ENABLED ? "research" : "library";

export default function ResearchPanel() {
  const { panelData, openPanel, activePanel, viewReplay } = useWorkspace();

  /**
   * A counter that steps every time the panel is opened.
   *
   * ⚠️ OPENING THE PANEL IS A FRESH START, NOT A RESUME. Both tabs used to come
   * back exactly as they were left — the newest report on one, the last keyword's
   * ads on the other — so the surface for STARTING research opened on research
   * already done, and the way to begin was to first dismiss what was there. Both
   * tabs reset to their entry screen on this key; past work stays one click away
   * in the history control and the chat.
   *
   * ⚠️ IT WATCHES activePanel, NOT openTick. Persistent panels are kept mounted
   * with display toggled (see ContextPanel), so there is no mount to hook. And
   * openTick is the wrong signal twice over: the sidebar opens with no data so it
   * never bumps, while a tab switch passes `{ tab }` so it always does — exactly
   * backwards. What "opened" means is that this panel became the active one.
   */
  /**
   * ⚠️ THE AD LIBRARY'S FILTERS LIVE UP HERE BECAUSE THE CONTROL DOES. They are
   * the tab's state by rights, but they are rendered in the panel's top row —
   * the only place with room beside the close X — and the tab bar belongs to the
   * shell. Lifting three values is cheaper than teaching the shell to reach into
   * a tab.
   */
  const [libraryFilters, setLibraryFilters] = useState(AD_LIBRARY_DEFAULTS);

  /**
   * Whether the open that just happened was a back/forward step rather than a
   * fresh arrival.
   *
   * ⚠️ THE RESET AND THE REPLAY FIGHT, AND THE RESET WINS BY A COMMIT. Stepping
   * back into this panel restores the grid in AdLibraryTab's own effect, which
   * runs BEFORE this one — children before parents. Then this bumps openKey, and
   * one commit later the reset effect below wipes exactly what the step had just
   * put back. The visible symptom was the mildest possible: the search came back
   * (the auto-search re-ran it) but the format, running-time and sort controls
   * the owner had set were silently at their defaults.
   *
   * ⚠️ AND IT IS DECIDED HERE, NOT IN THE TAB, because only this component knows
   * what an ARRIVAL is. A one-shot "a replay happened" flag set in the tab would
   * linger whenever a step moved within this panel — no arrival, so nothing ever
   * consumes it — and would then suppress the reset on the next genuine open.
   * Comparing the replay's seq against the one banked at the last arrival has no
   * such tail: a step taken while this panel was already open is banked on the
   * spot and can never be mistaken for the cause of a later open.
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
   * ⚠️ THE TAB LIVES IN `panelData.tab`, AND THAT KEY IS SHARED. `tab` is a real
   * URL param, which is what lets a chat card open the tab it means and what
   * carries a tab across a refresh — a panelData key the URL does not hold is
   * deleted a tick after it is set (see project_panel_data_url_echo).
   *
   * The catch is that the campaign detail page writes the same param, and syncUrl
   * deliberately never clears it, so a stale `tab=creatives` can arrive here from
   * a campaign the owner was just looking at. Validating against our own ids
   * rather than trusting the value is what keeps that from rendering nothing.
   */
  const activeTab = TAB_IDS.has(panelData?.tab) ? panelData.tab : DEFAULT_TAB;

  /**
   * ⚠️ THE TAB IS THE ONLY THING WRITTEN BACK, AND DROPPING THE REST IS THE POINT.
   * Carrying `ads`/`searchTerm` through would re-fire the Ad Library's seed effect
   * (openPanel bumps openTick), which re-seeds the grid from the chat card's
   * original payload and silently discards every page the owner loaded after it.
   * Passing the tab alone makes that effect a no-op, and the ads survive because
   * they live in the tab's own state — with the conversation's persisted set as
   * the baseline a refresh restores from.
   */
  const selectTab = useCallback((tab) => {
    openPanel("research", { tab });
  }, [openPanel]);

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      {/* pr-9 keeps the row clear of the panel's close X (absolute top-3 right-3),
          which is what "to the left of the X" means in practice — the filters sit
          at the end of this row and the padding holds the gap. */}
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

      {/* ⚠️ ONLY WHEN THERE ARE TWO OF THEM. With Blot's Research behind its kill
          switch there is exactly one tab here, and a tab bar of one under a tab bar
          of three is a control that answers nothing. It comes back, as a second
          row, the moment the flag turns the other tab on. */}
      {TABS.length > 1 && (
        <div className="mb-3 pl-1">
          <PlanTabs tabs={TABS} activeTab={activeTab} onTabChange={selectTab} />
        </div>
      )}

      <div className="flex-1 min-h-0">
        {/* ⚠️ NOT MOUNTED AT ALL WHEN OFF. Rendering it hidden would still let
            BlotResearchTab's hooks fetch run history behind a tab nobody can
            reach. */}
        {COMPETITOR_RESEARCH_ENABLED && (
          <div className={activeTab === "research" ? "h-full min-h-0" : "hidden"}>
            <BlotResearchTab openKey={openKey} />
          </div>
        )}
        <div className={activeTab === "library" ? "h-full min-h-0" : "hidden"}>
          {/* The tab writes back too, because Active status moved into its
              toolbar — the filters still live up here so the Country popover in
              the header can read them. */}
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
