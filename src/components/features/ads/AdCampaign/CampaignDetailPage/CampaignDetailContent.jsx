"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMetaCampaign, useCampaignHealth } from "@/hooks";
import { useCampaigns, useCampaignPlan, useOverviewSynthesis } from "@/hooks/campaign";
import CampaignHeader from "./CampaignHeader";
import CampaignTabs from "./CampaignTabs";
import { CampaignTab } from "./CampaignTab";
import CampaignTabView from "./CampaignTabView";
import PlanTab from "./PlanTab";
import DraftOverviewTab from "./DraftOverviewTab";
import { CampaignLoadingState, CampaignErrorState } from "./CampaignDetailPageStates";

const VALID_TABS = ["overview", "campaign", "plan"];
const VALID_VIEWS = ["campaign", "adsets", "ads", "assets"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function CampaignDetailContent({ campaignId }) {
  const searchParams = useSearchParams();

  // A Blot UUID means this is a local draft (not yet on Meta). For drafts we
  // must skip the Meta API fetch — that's what produces the "Object with ID
  // … does not exist" error when a draft row is opened from CampaignsPanel.
  const isDraft = typeof campaignId === "string" && UUID_RE.test(campaignId);

  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams?.get("tab");
    return VALID_TABS.includes(t) ? t : "overview";
  });
  const [activeView, setActiveView] = useState(() => {
    const v = searchParams?.get("view");
    return VALID_VIEWS.includes(v) ? v : "campaign";
  });
  const [datePreset, setDatePreset] = useState("maximum");
  const [scrolled, setScrolled] = useState(false);
  const scrollRef = useRef(null);

  const metaIdForFetch = isDraft ? null : campaignId;
  const { campaign: metaCampaign, isLoading: metaLoading, error: metaError } = useMetaCampaign(metaIdForFetch);
  const { health, diagnoses, actions, mutate: refreshHealth } = useCampaignHealth(metaIdForFetch);
  const { campaigns: dbCampaigns, isLoading: dbLoading } = useCampaigns();

  const draftRecord = useMemo(
    () => (isDraft ? dbCampaigns.find((c) => c.id === campaignId) || null : null),
    [isDraft, dbCampaigns, campaignId],
  );
  const campaign = isDraft ? draftRecord : metaCampaign;
  const isLoading = isDraft ? dbLoading : metaLoading;
  const error = isDraft ? null : metaError;

  // Hoisted so the Reanalyze control can live in the tab row. SWR dedupes by
  // key, so OverviewTab calling these hooks again is free (shared cache).
  // Synthesis only fetches when a plan exists — preserves cost gate. Drafts
  // skip synthesis entirely (it operates on Meta insights).
  const { plan, isLoading: isPlanLoading } = useCampaignPlan(campaign?.id);
  const synthesis = useOverviewSynthesis(!isDraft && plan ? campaign?.id : null);

  // Add a subtle shadow under the sticky header when the content has scrolled
  // away from the top — gives a soft visual cue that there's more above.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    function onScroll() {
      setScrolled(el.scrollTop > 4);
    }
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [campaign]);

  // Sync tab + view to URL so refresh / share-link survives. Mirrors
  // WorkspaceContext's pattern: replaceState (no router push) so the panel
  // and chat scope query params don't trigger a Next.js navigation cycle.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (activeTab === "overview") {
      url.searchParams.delete("tab");
      url.searchParams.delete("view");
    } else {
      url.searchParams.set("tab", activeTab);
      if (activeTab === "campaign") {
        url.searchParams.set("view", activeView);
      } else {
        url.searchParams.delete("view");
      }
    }
    window.history.replaceState(null, "", url.toString());
  }, [activeTab, activeView]);

  // Drafts only have Overview + Plan — the Campaign tab depends on Meta
  // insights that don't exist yet. Snap back if a stale ?tab=campaign URL
  // restores it on a draft.
  useEffect(() => {
    if (isDraft && activeTab === "campaign") setActiveTab("overview");
  }, [isDraft, activeTab]);

  if (isLoading) {
    return (
      <div className="py-12 text-center">
        <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate">Loading campaign...</p>
      </div>
    );
  }

  if (error || !campaign) {
    return (
      <div className="py-12 text-center">
        <p className="text-red-600 mb-2">Failed to load campaign</p>
        <p className="text-sm text-slate">{error || `Campaign ${campaignId} not found`}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div
        className={`sticky top-0 bg-paper/70 z-10 transition-shadow duration-200 ${
          scrolled ? "shadow-[0_2px_8px_-2px_rgba(15,23,42,0.06)]" : ""
        }`}
      >
        <CampaignHeader campaign={campaign} />
        <CampaignTabs
          activeTab={activeTab}
          onTabChange={setActiveTab}
          datePreset={datePreset}
          onDatePresetChange={setDatePreset}
          showReanalyze={!isDraft && !!plan}
          lastAnalyzedAt={synthesis.lastAnalyzedAt || plan?.last_analyzed_at}
          onReanalyze={synthesis.refresh}
          isRefreshing={synthesis.isRefreshing}
          draftMode={isDraft}
        />
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto pt-6 pr-3">
        {activeTab === "overview" && (
          isDraft ? (
            <DraftOverviewTab campaign={campaign} onSwitchToPlan={() => setActiveTab("plan")} />
          ) : (
            <CampaignTab
              campaign={campaign}
              datePreset={datePreset}
              health={health}
              diagnoses={diagnoses}
              actions={actions}
              onActionStatusChange={refreshHealth}
              scrollContainerRef={scrollRef}
            />
          )
        )}
        {activeTab === "campaign" && !isDraft && (
          <CampaignTabView
            campaign={campaign}
            datePreset={datePreset}
            activeView={activeView}
            onViewChange={setActiveView}
          />
        )}
        {activeTab === "plan" && <PlanTab campaign={campaign} />}
      </div>
    </div>
  );
}
