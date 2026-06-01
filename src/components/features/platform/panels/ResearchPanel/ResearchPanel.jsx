"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MagnifyingGlassIcon, BookmarkIcon, XMarkIcon } from "@heroicons/react/24/outline";
import EmptyState from "@/components/ui/EmptyState/EmptyState";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  useSavedCompetitorAds,
  saveCompetitorAd,
  unsaveCompetitorAd,
} from "@/hooks/research/useSavedCompetitorAds";
import ResearchTabs from "./ResearchTabs";
import CompetitorAdCard from "./CompetitorAdCard";
import CompetitorAdModal from "./CompetitorAdModal";

export default function ResearchPanel() {
  const { panelData, openTick, activeConversationId } = useWorkspace();
  const { ads: savedAds, savedIds, mutate } = useSavedCompetitorAds();

  // Identity comes from the workspace (mirrors useConversations.currentId), NOT
  // useParams — new chat and replaceState-based switches don't update route
  // params, so useParams would go stale and bleed one chat's ads into another.
  // null = a fresh/unsaved chat → the panel shows empty.
  const convId = activeConversationId;
  const convIdRef = useRef(convId);
  convIdRef.current = convId;

  const [activeTab, setActiveTab] = useState("search");
  const [searchAds, setSearchAds] = useState([]);
  const [searchTerm, setSearchTerm] = useState(null);
  const [country, setCountry] = useState("US");
  const [cursor, setCursor] = useState(null); // page cursor for "Find 10 more"
  const [selectedAd, setSelectedAd] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Per-conversation research, kept for the session so returning to a chat shows
  // its results — including everything pulled via "Find 10 more". The panel is a
  // persistent panel (mounted once), so this Map survives navigation. The DB
  // (/api/research/latest) is the cross-reload baseline.
  // Map<convId, { ads, searchTerm, country, cursor }>.
  const cacheRef = useRef(new Map());

  // Write-through: keep React state and the conversation's cache entry in sync.
  const setResearch = useCallback((s) => {
    const next = {
      ads: s.ads || [],
      searchTerm: s.searchTerm ?? null,
      country: s.country || "US",
      cursor: s.cursor ?? null,
    };
    setSearchAds(next.ads);
    setSearchTerm(next.searchTerm);
    setCountry(next.country);
    setCursor(next.cursor);
    if (convIdRef.current) cacheRef.current.set(convIdRef.current, next);
  }, []);

  const clearDisplay = useCallback(() => {
    setSearchAds([]);
    setSearchTerm(null);
    setCursor(null);
    setSelectedAd(null);
  }, []);

  // Clear results: empty the panel AND the conversation's cached set so it stays
  // empty on the next visit (until new research runs).
  const clearSearch = useCallback(() => {
    clearDisplay();
    if (convIdRef.current) {
      cacheRef.current.set(convIdRef.current, { ads: [], searchTerm: null, country: "US", cursor: null });
    }
  }, [clearDisplay]);

  // A chat "View competitor ads" card opens the panel with a specific payload —
  // show it immediately (no DB round-trip) and cache it for this conversation.
  useEffect(() => {
    if (panelData?.ads && Array.isArray(panelData.ads)) {
      setResearch({
        ads: panelData.ads,
        searchTerm: panelData.searchTerm,
        country: panelData.country,
        cursor: panelData.cursor,
      });
      setActiveTab("search");
    }
  }, [openTick, panelData?.ads, panelData?.searchTerm, setResearch]);

  // The one place that decides what the panel shows for a conversation. On a
  // conversation change: restore from the session cache → else load the most
  // recent research from the DB → else empty. New chat (convId null) → empty.
  // prevConvRef starts undefined so the first mount loads (it never matches a
  // real id or null). The forConv guard drops results from a chat we left.
  const prevConvRef = useRef(undefined);
  useEffect(() => {
    if (prevConvRef.current === convId) return;
    prevConvRef.current = convId;
    setSelectedAd(null);

    if (!convId) { clearDisplay(); setLoading(false); return; }

    const cached = cacheRef.current.get(convId);
    if (cached) {
      setSearchAds(cached.ads || []);
      setSearchTerm(cached.searchTerm ?? null);
      setCountry(cached.country || "US");
      setCursor(cached.cursor ?? null);
      setLoading(false);
      return;
    }

    clearDisplay();
    const forConv = convId;
    setLoading(true);
    fetch(`/api/research/latest?conversationId=${encodeURIComponent(forConv)}`)
      .then((r) => r.json())
      .then(({ research }) => {
        if (forConv !== convIdRef.current) return; // switched away mid-flight
        if (research?.ads?.length) {
          setResearch({
            ads: research.ads,
            searchTerm: research.search_term,
            country: research.country,
            cursor: research.cursor,
          });
        } else {
          clearDisplay();
          cacheRef.current.set(forConv, { ads: [], searchTerm: null, country: "US", cursor: null });
        }
      })
      .catch(() => {})
      .finally(() => { if (forConv === convIdRef.current) setLoading(false); });
  }, [convId, clearDisplay, setResearch]);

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

  // Pull the next page of competitor ads for the current term and append the
  // fresh ones at the bottom (cursor pages don't overlap; dedup is a safety net).
  // setResearch persists the grown list to this conversation's cache so it's
  // there when the user navigates back.
  const handleFindMore = async () => {
    if (!searchTerm || loadingMore) return;
    setLoadingMore(true);
    try {
      const qs = new URLSearchParams({ query: searchTerm, country });
      if (cursor) qs.set("cursor", cursor);
      const res = await fetch(`/api/research/search?${qs.toString()}`);
      const data = await res.json();
      const seen = new Set(searchAds.map((a) => a.id));
      const fresh = (data.ads || []).filter((a) => !seen.has(a.id)).slice(0, 10);
      setResearch({
        ads: [...searchAds, ...fresh],
        searchTerm,
        country,
        cursor: data.cursor || null,
      });
    } catch (err) {
      console.error("[ResearchPanel] find more failed:", err.message);
    } finally {
      setLoadingMore(false);
    }
  };

  // Unified favorite toggle for the detail modal — works whether the ad was
  // opened from the Search or Saved grid (savedIds is the source of truth).
  const selectedSaved = selectedAd ? savedIds.has(selectedAd.id) : false;
  const toggleSelectedSave = () => {
    if (!selectedAd) return;
    if (selectedSaved) handleUnsaveByMetaId(selectedAd.id);
    else handleSave(selectedAd);
  };

  const isSearchEmpty = activeTab === "search" && searchAds.length === 0 && !loading;
  const isSavedEmpty = activeTab === "saved" && savedAds.length === 0;

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex items-center gap-2 mb-3 px-1">
        <h2 className="text-lg font-semibold text-ink">Research</h2>
        {searchTerm && activeTab === "search" && (
          <span className="text-sm text-slate truncate min-w-0">&middot; &ldquo;{searchTerm}&rdquo;</span>
        )}
        {activeTab === "search" && searchAds.length > 0 && (
          <button
            type="button"
            onClick={clearSearch}
            className="shrink-0 inline-flex items-center gap-1 text-xs text-slate hover:text-ink transition-colors"
            aria-label="Clear research results"
          >
            <XMarkIcon className="w-3.5 h-3.5" />
            Clear results
          </button>
        )}
      </div>

      <ResearchTabs
        activeTab={activeTab}
        onChange={setActiveTab}
        searchCount={searchAds.length}
        savedCount={savedAds.length}
      />

      <div className="flex-1 min-h-0 overflow-y-auto mt-3">
        {activeTab === "search" && loading && searchAds.length === 0 && (
          <p className="text-sm text-slate/65 text-center mt-8">Loading research…</p>
        )}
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
                  onOpen={() => setSelectedAd(ad)}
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
                onOpen={() => setSelectedAd(row.ad_data)}
              />
            ))}
          </div>
        )}
      </div>

      {activeTab === "search" && searchTerm && searchAds.length > 0 && (
        <div className="shrink-0 pt-3 mt-1 border-t border-slate/15">
          <button
            type="button"
            onClick={handleFindMore}
            disabled={loadingMore}
            className="w-full inline-flex items-center justify-center px-3 py-2 rounded-lg border border-slate/15 text-sm font-medium text-ink hover:bg-slate/5 active:bg-slate/10 disabled:opacity-50 disabled:cursor-default transition-colors"
          >
            {loadingMore ? "Finding…" : "Find 10 more"}
          </button>
        </div>
      )}

      <CompetitorAdModal
        ad={selectedAd}
        isOpen={!!selectedAd}
        onClose={() => setSelectedAd(null)}
        saved={selectedSaved}
        onToggleSave={toggleSelectedSave}
      />
    </div>
  );
}
