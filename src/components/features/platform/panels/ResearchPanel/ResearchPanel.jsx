"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import EmptyState from "@/components/ui/EmptyState/EmptyState";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  useSavedCompetitorAds,
  saveCompetitorAd,
  unsaveCompetitorAd,
} from "@/hooks/research/useSavedCompetitorAds";
import ResearchTabs from "./ResearchTabs";
import ResearchTip from "./ResearchTip";
import SavedLibrary from "./SavedLibrary";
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

  // Durably persist the conversation's research set onto its research message so
  // it survives reload (find-more pages live only in client state otherwise).
  // Fire-and-forget: the session cache already reflects the change.
  const persistResearch = useCallback((ads, nextCursor) => {
    const id = convIdRef.current;
    if (!id) return;
    fetch("/api/research/latest", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: id, ads, cursor: nextCursor ?? null }),
    }).catch(() => {});
  }, []);

  // Clear results: empty the panel, its session cache, and the persisted set so
  // it stays empty on the next visit and after reload (until new research runs).
  const clearSearch = useCallback(() => {
    clearDisplay();
    if (convIdRef.current) {
      cacheRef.current.set(convIdRef.current, { ads: [], searchTerm: null, country: "US", cursor: null });
    }
    persistResearch([], null);
  }, [clearDisplay, persistResearch]);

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

    const cachedAds = cacheRef.current.get(convId);
    if (cachedAds) {
      setSearchAds(cachedAds.ads || []);
      setSearchTerm(cachedAds.searchTerm ?? null);
      setCountry(cachedAds.country || "US");
      setCursor(cachedAds.cursor ?? null);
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

  // Optimistic save: drop a placeholder row into the SWR cache immediately so
  // the bookmark flips filled the instant the user clicks (no wait on the POST),
  // then swap in the real row. rollbackOnError restores the cache if the save
  // fails. revalidate:false — the POST returns the authoritative row, so no refetch.
  const handleSave = async (ad) => {
    const optimisticRow = {
      id: `optimistic-${ad.id}`,
      meta_ad_id: ad.id,
      search_term: searchTerm,
      ad_data: ad,
    };
    try {
      await mutate(
        async (current) => {
          const saved = await saveCompetitorAd({ meta_ad_id: ad.id, search_term: searchTerm, ad_data: ad });
          const others = (current?.ads || []).filter((r) => r.meta_ad_id !== ad.id);
          return { ...current, ads: [saved, ...others] };
        },
        {
          optimisticData: (current) => {
            const others = (current?.ads || []).filter((r) => r.meta_ad_id !== ad.id);
            return { ...current, ads: [optimisticRow, ...others] };
          },
          rollbackOnError: true,
          revalidate: false,
        },
      );
    } catch (err) {
      console.error("[ResearchPanel] save failed:", err.message);
    }
  };

  // Optimistic unsave by row id — remove the row from the cache right away.
  const removeRowOptimistically = async (rowId) => {
    await mutate(
      async (current) => {
        await unsaveCompetitorAd(rowId);
        return { ...current, ads: (current?.ads || []).filter((r) => r.id !== rowId) };
      },
      {
        optimisticData: (current) => ({ ...current, ads: (current?.ads || []).filter((r) => r.id !== rowId) }),
        rollbackOnError: true,
        revalidate: false,
      },
    );
  };

  const handleUnsaveByMetaId = async (metaAdId) => {
    const row = savedAds.find((a) => a.meta_ad_id === metaAdId);
    if (!row) return;
    try {
      await removeRowOptimistically(row.id);
    } catch (err) {
      console.error("[ResearchPanel] unsave failed:", err.message);
    }
  };

  const handleUnsaveByRowId = async (rowId) => {
    try {
      await removeRowOptimistically(rowId);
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
      const combined = [...searchAds, ...fresh];
      setResearch({ ads: combined, searchTerm, country, cursor: data.cursor || null });
      persistResearch(combined, data.cursor || null); // survive reload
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

      <div className="mb-3">
        <ResearchTip />
      </div>

      <div className="mt-1">
        <ResearchTabs
          activeTab={activeTab}
          onChange={setActiveTab}
          searchCount={searchAds.length}
          savedCount={savedAds.length}
        />
      </div>

      <div className="@container flex-1 min-h-0 overflow-y-auto mt-3">
        {activeTab === "saved" ? (
          <SavedLibrary
            rows={savedAds}
            onUnsave={handleUnsaveByRowId}
            onOpenAd={setSelectedAd}
          />
        ) : (
          <>
            {loading && searchAds.length === 0 && (
              <p className="text-sm text-slate/65 text-center mt-8">Loading research…</p>
            )}
            {!loading && searchAds.length === 0 && (
              <EmptyState
                icon={<MagnifyingGlassIcon className="w-10 h-10" />}
                title="Find competitor ads"
                description="Ask Blot in chat to find competitors with keywords. The top ads will appear here."
              />
            )}
            {searchAds.length > 0 && (
              <>
                <p className="text-xs text-slate/65 leading-relaxed mb-3 px-1">
                  {"Meta doesn't share competitors' spend or results. The best public signal is how long an ad has run, so these are sorted longest-running first."}
                </p>
                <div className="grid grid-cols-1 @min-[360px]:grid-cols-2 @min-[520px]:grid-cols-3 @min-[860px]:grid-cols-4 gap-3">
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
          </>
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
