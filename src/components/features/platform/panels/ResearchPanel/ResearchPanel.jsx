"use client";

import { useEffect, useState } from "react";
import { MagnifyingGlassIcon, BookmarkIcon } from "@heroicons/react/24/outline";
import EmptyState from "@/components/ui/EmptyState/EmptyState";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  useSavedCompetitorAds,
  saveCompetitorAd,
  unsaveCompetitorAd,
} from "@/hooks/research/useSavedCompetitorAds";
import ResearchTabs from "./ResearchTabs";
import CompetitorAdCard from "./CompetitorAdCard";

export default function ResearchPanel() {
  const { panelData, openTick } = useWorkspace();
  const { ads: savedAds, savedIds, mutate } = useSavedCompetitorAds();

  const [activeTab, setActiveTab] = useState("search");
  const [searchAds, setSearchAds] = useState([]);
  const [searchTerm, setSearchTerm] = useState(null);

  // Whenever the panel is opened with a new payload (openTick increments),
  // replace the search results and snap to the Search tab. Without this,
  // a user mid-Saved-tab who clicks "View competitor ads" in chat would
  // miss the new results until they manually switched tabs.
  useEffect(() => {
    if (panelData?.ads && Array.isArray(panelData.ads)) {
      setSearchAds(panelData.ads);
      setSearchTerm(panelData.searchTerm || null);
      setActiveTab("search");
    }
  }, [openTick, panelData?.ads, panelData?.searchTerm]);

  const handleSave = async (ad) => {
    try {
      await saveCompetitorAd(
        {
          meta_ad_id: ad.id,
          search_term: searchTerm,
          ad_data: ad,
        },
        mutate,
      );
    } catch (err) {
      console.error("[ResearchPanel] save failed:", err.message);
    }
  };

  const handleUnsaveByMetaId = async (metaAdId) => {
    const row = savedAds.find((a) => a.meta_ad_id === metaAdId);
    if (!row) return;
    try {
      await unsaveCompetitorAd(row.id, mutate);
    } catch (err) {
      console.error("[ResearchPanel] unsave failed:", err.message);
    }
  };

  const handleUnsaveByRowId = async (rowId) => {
    try {
      await unsaveCompetitorAd(rowId, mutate);
    } catch (err) {
      console.error("[ResearchPanel] unsave failed:", err.message);
    }
  };

  const isSearchEmpty = activeTab === "search" && searchAds.length === 0;
  const isSavedEmpty = activeTab === "saved" && savedAds.length === 0;

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex items-center gap-2 mb-3 px-1">
        <h2 className="text-lg font-semibold text-ink">Research</h2>
        {searchTerm && activeTab === "search" && (
          <span className="text-sm text-slate truncate">&middot; &ldquo;{searchTerm}&rdquo;</span>
        )}
      </div>

      <ResearchTabs
        activeTab={activeTab}
        onChange={setActiveTab}
        searchCount={searchAds.length}
        savedCount={savedAds.length}
      />

      <div className="flex-1 min-h-0 overflow-y-auto mt-3">
        {isSearchEmpty && (
          <EmptyState
            icon={<MagnifyingGlassIcon className="w-10 h-10" />}
            title="Find competitor ads"
            description="Ask Blot in chat to find competitors with keywords. The top ads will appear here."
          />
        )}
        {isSavedEmpty && (
          <EmptyState
            icon={<BookmarkIcon className="w-10 h-10" />}
            title="No saved ads yet"
            description="Save ads from Search to keep them here for later."
          />
        )}
        {activeTab === "search" && searchAds.length > 0 && (
          <>
            <p className="text-xs text-slate/65 leading-relaxed mb-3 px-1">
              {"Meta doesn't share competitors' spend or results. The best public signal is how long an ad has run, so these are sorted longest-running first."}
            </p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
              {searchAds.map((ad) => (
                <CompetitorAdCard
                  key={ad.id}
                  ad={ad}
                  saved={savedIds.has(ad.id)}
                  onSave={() => handleSave(ad)}
                  onUnsave={() => handleUnsaveByMetaId(ad.id)}
                />
              ))}
            </div>
          </>
        )}
        {activeTab === "saved" && savedAds.length > 0 && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
            {savedAds.map((row) => (
              <CompetitorAdCard
                key={row.id}
                ad={row.ad_data}
                saved
                onUnsave={() => handleUnsaveByRowId(row.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
