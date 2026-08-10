"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MagnifyingGlassIcon, XMarkIcon, BookmarkIcon, ArrowLeftIcon } from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon } from "@heroicons/react/24/solid";
import EmptyState from "@/components/ui/EmptyState/EmptyState";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  useSavedCompetitorAds,
  saveCompetitorAd,
  unsaveCompetitorAd,
} from "@/hooks/research/useSavedCompetitorAds";
import { filterByMedia, mediaCounts, mediaFilterToApi } from "@/lib/ads/research/mediaKind";
import { sortResearchAds } from "@/lib/ads/research/sortResearchAds";
import ResearchTip from "./ResearchTip";
import ResearchSkeleton from "./ResearchSkeleton";
import ResearchFilters from "./ResearchFilters";
import SavedLibrary from "./SavedLibrary";
import CompetitorAdCard from "./CompetitorAdCard";
import CompetitorAdModal from "./CompetitorAdModal";

export default function ResearchPanel() {
  const { panelData, openTick, activeConversationId } = useWorkspace();
  const { ads: savedAds, savedIds, isLoading: savedLoading, mutate } = useSavedCompetitorAds();

  // Identity comes from the workspace (mirrors useConversations.currentId), NOT
  // useParams — new chat and replaceState-based switches don't update route
  // params, so useParams would go stale and bleed one chat's ads into another.
  // null = a fresh/unsaved chat → the panel shows empty.
  const convId = activeConversationId;
  const convIdRef = useRef(convId);
  convIdRef.current = convId;

  // Competitor ads (Meta Ad Library) are the panel's only view. The Instagram
  // own-posts view is parked with its Settings integration — ResearchViewTabs and
  // InstagramResearch stay on disk, unimported, for when that comes back.
  const [activeTab, setActiveTab] = useState("search");
  const [searchAds, setSearchAds] = useState([]);
  const [searchTerm, setSearchTerm] = useState(null);
  const [country, setCountry] = useState("US");
  // One cursor PER media type. A cursor is a position in the result set the
  // whole param set defines, so the unfiltered cursor can't page a video-only
  // search. A filter we've never paged simply has none and starts from page 1
  // (handleLoadMore dedupes the overlap).
  const [cursors, setCursors] = useState({});
  // The media type the SERVER search ran under (ALL unless Blot narrowed it).
  // "All" in the panel means "whatever that search covered", not "everything".
  const [searchMediaType, setSearchMediaType] = useState("ALL");
  const [selectedAd, setSelectedAd] = useState(null);
  // Start loading when a saved set is about to be restored, so opening the panel
  // lands on a skeleton rather than flashing "Find competitor ads" at someone
  // whose research is one fetch away. Effects run after the first paint, so
  // useState(false) here guarantees a frame of the wrong screen — and that frame
  // is the whole panel reading as empty. Nothing to restore (a fresh chat, or a
  // chat card that already handed us its ads) starts false and stays false.
  const [loading, setLoading] = useState(
    () => !!activeConversationId && !panelData?.ads?.length,
  );
  const [loadingMore, setLoadingMore] = useState(false);
  // Last failed save/unsave, shown under the header until the next attempt.
  const [actionError, setActionError] = useState(null);
  // View-only controls: both are free and never hit the network. The filter
  // narrows what's loaded; the sort reorders it. Relevance is the load order.
  const [mediaFilter, setMediaFilter] = useState("all");
  const [sortBy, setSortBy] = useState("relevance");

  // After "Load more" appends a page, scroll the user to the first new ad.
  const gridRef = useRef(null);
  const [scrollToId, setScrollToId] = useState(null);

  // Per-conversation research, kept for the session so returning to a chat shows
  // its results — including everything pulled via "Find 10 more". The panel is a
  // persistent panel (mounted once), so this Map survives navigation. The DB
  // (/api/research/latest) is the cross-reload baseline.
  // Map<convId, { ads, searchTerm, country, cursors, searchMediaType }>.
  const cacheRef = useRef(new Map());

  // Write-through: keep React state and the conversation's cache entry in sync.
  const setResearch = useCallback((s) => {
    const next = {
      ads: s.ads || [],
      searchTerm: s.searchTerm ?? null,
      country: s.country || "US",
      cursors: s.cursors || {},
      searchMediaType: s.searchMediaType || "ALL",
    };
    setSearchAds(next.ads);
    setSearchTerm(next.searchTerm);
    setCountry(next.country);
    setCursors(next.cursors);
    setSearchMediaType(next.searchMediaType);
    if (convIdRef.current) cacheRef.current.set(convIdRef.current, next);
  }, []);

  const clearDisplay = useCallback(() => {
    setSearchAds([]);
    setSearchTerm(null);
    setCursors({});
    setSearchMediaType("ALL");
    setSelectedAd(null);
    setMediaFilter("all");
    setSortBy("relevance");
  }, []);

  // Durably persist the conversation's research set onto its research message so
  // it survives reload (find-more pages live only in client state otherwise).
  // Fire-and-forget: the session cache already reflects the change.
  const persistResearch = useCallback((ads, nextCursors, mediaType) => {
    const id = convIdRef.current;
    if (!id) return;
    fetch("/api/research/latest", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationId: id,
        ads,
        cursors: nextCursors || {},
        media_type: mediaType || "ALL",
      }),
    }).catch(() => {});
  }, []);

  // Clear results: empty the panel, its session cache, and the persisted set so
  // it stays empty on the next visit and after reload (until new research runs).
  const clearSearch = useCallback(() => {
    clearDisplay();
    if (convIdRef.current) {
      cacheRef.current.set(convIdRef.current, {
        ads: [], searchTerm: null, country: "US", cursors: {}, searchMediaType: "ALL",
      });
    }
    persistResearch([], {}, "ALL");
  }, [clearDisplay, persistResearch]);

  // A chat "View competitor ads" card opens the panel with a specific payload —
  // show it immediately (no DB round-trip) and cache it for this conversation.
  useEffect(() => {
    if (panelData?.ads && Array.isArray(panelData.ads)) {
      const media = panelData.mediaType || "ALL";
      setResearch({
        ads: panelData.ads,
        searchTerm: panelData.searchTerm,
        country: panelData.country,
        // Seed the cursor under the media type it was fetched with, so the first
        // "Load more" continues that search instead of restarting it.
        cursors: panelData.cursor ? { [media]: panelData.cursor } : {},
        searchMediaType: media,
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
      setCursors(cachedAds.cursors || {});
      setSearchMediaType(cachedAds.searchMediaType || "ALL");
      setMediaFilter("all");
      setSortBy("relevance");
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
          const media = research.media_type || "ALL";
          setResearch({
            ads: research.ads,
            searchTerm: research.search_term,
            country: research.country,
            // `cursors` on newer rows; older rows only ever stored a single
            // `cursor`, which belonged to whatever media type they searched.
            cursors: research.cursors || (research.cursor ? { [media]: research.cursor } : {}),
            searchMediaType: media,
          });
        } else {
          clearDisplay();
          cacheRef.current.set(forConv, {
            ads: [], searchTerm: null, country: "US", cursors: {}, searchMediaType: "ALL",
          });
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
      setActionError(null);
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
      setActionError(err.message || "Couldn't save that ad. Try again.");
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

  // A failed unsave rolls the row back into the grid, which on its own just looks
  // like the click didn't register. Say what went wrong instead of failing quietly.
  const handleUnsaveByMetaId = async (metaAdId) => {
    const row = savedAds.find((a) => a.meta_ad_id === metaAdId);
    if (!row) return;
    try {
      setActionError(null);
      await removeRowOptimistically(row.id);
    } catch (err) {
      console.error("[ResearchPanel] unsave failed:", err.message);
      setActionError(err.message || "Couldn't remove that ad. Try again.");
    }
  };

  const handleUnsaveByRowId = async (rowId) => {
    try {
      setActionError(null);
      await removeRowOptimistically(rowId);
    } catch (err) {
      console.error("[ResearchPanel] unsave failed:", err.message);
      setActionError(err.message || "Couldn't remove that ad. Try again.");
    }
  };

  // Load more pages the ACTIVE filter, so asking for more video gets more video
  // rather than another mixed page you'd have to filter again. This is the only
  // control in the panel that spends a paid search, hence the explicit label.
  //
  // "All" pages whatever the original search covered — if Blot searched video,
  // "all" here still means that video search, not a fresh unfiltered one.
  const loadMoreApiMedia = mediaFilter === "all" ? searchMediaType : mediaFilterToApi(mediaFilter);

  const handleLoadMore = async () => {
    if (!searchTerm || loadingMore) return;
    setLoadingMore(true);
    setActionError(null);
    try {
      const qs = new URLSearchParams({ query: searchTerm, country });
      if (loadMoreApiMedia !== "ALL") qs.set("media_type", loadMoreApiMedia);
      // No cursor for this media type yet means we've never paged it — start at
      // page 1. It will re-serve ads we already hold; the dedupe below drops them.
      const cursor = cursors[loadMoreApiMedia];
      if (cursor) qs.set("cursor", cursor);

      const res = await fetch(`/api/research/search?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Search failed (HTTP ${res.status})`);

      const seen = new Set(searchAds.map((a) => a.id));
      const fresh = (data.ads || []).filter((a) => !seen.has(a.id));
      const nextCursors = { ...cursors, [loadMoreApiMedia]: data.cursor || null };
      if (!fresh.length) {
        // Nothing new: still bank the cursor so the next click moves forward
        // instead of re-fetching this same page.
        setCursors(nextCursors);
        setActionError("No more ads for that search. Try a different keyword.");
        return;
      }
      const combined = [...searchAds, ...fresh];
      setResearch({
        ads: combined, searchTerm, country, cursors: nextCursors, searchMediaType,
      });
      persistResearch(combined, nextCursors, searchMediaType); // survive reload
      setScrollToId(fresh[0].id); // jump to the first new ad after it renders
    } catch (err) {
      console.error("[ResearchPanel] load more failed:", err.message);
      setActionError(err.message || "Couldn't load more ads. Try again.");
    } finally {
      setLoadingMore(false);
    }
  };

  // What the grid actually renders: the loaded set narrowed by the media filter,
  // then reordered. Both are pure view operations over ads we already paid for.
  const counts = mediaCounts(searchAds);
  const visibleAds = sortResearchAds(filterByMedia(searchAds, mediaFilter), sortBy);

  // Once the appended page has rendered, smooth-scroll the first NEW ad into
  // view. Resolve it by id, not by index — the grid shows the filtered+sorted
  // list, so a freshly appended ad is rarely last and may not be visible at all.
  useEffect(() => {
    if (scrollToId == null) return;
    const idx = visibleAds.findIndex((a) => a.id === scrollToId);
    if (idx >= 0) {
      gridRef.current?.children?.[idx]?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    setScrollToId(null);
  }, [scrollToId, visibleAds]);

  // Unified favorite toggle for the detail modal — works whether the ad was
  // opened from the Search or Saved grid (savedIds is the source of truth).
  const selectedSaved = selectedAd ? savedIds.has(selectedAd.id) : false;
  const toggleSelectedSave = () => {
    if (!selectedAd) return;
    if (selectedSaved) handleUnsaveByMetaId(selectedAd.id);
    else handleSave(selectedAd);
  };

  const showingSaved = activeTab === "saved";

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      {/* pr-9 keeps the right-aligned actions clear of the panel's close X (absolute top-3 right-3). */}
      <div className="flex items-center gap-2 mb-3 pl-1 pr-9">
        <h2 className="text-lg font-semibold text-ink shrink-0">Research</h2>
        {searchTerm && activeTab === "search" && (
          <span className="text-sm text-slate truncate min-w-0">&middot; &ldquo;{searchTerm}&rdquo;</span>
        )}
        {/* Clearing acts on the results for this term, so it sits with the term
            rather than off in the right-hand actions. */}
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
        <div className="ml-auto shrink-0 flex items-center gap-3">
          {showingSaved && (
            <button
              type="button"
              onClick={() => setActiveTab("search")}
              className="inline-flex items-center gap-1 text-xs text-slate hover:text-ink transition-colors"
            >
              <ArrowLeftIcon className="w-3.5 h-3.5" />
              Back to research
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab(showingSaved ? "search" : "saved")}
            className={`inline-flex items-center gap-1 text-xs transition-colors ${
              showingSaved ? "text-plum" : "text-slate hover:text-ink"
            }`}
            aria-label="View saved ads"
          >
            {showingSaved ? (
              <BookmarkSolidIcon className="w-3.5 h-3.5" />
            ) : (
              <BookmarkIcon className="w-3.5 h-3.5" />
            )}
            Saved
            {savedAds.length > 0 && <span className="text-slate/65">{savedAds.length}</span>}
          </button>
        </div>
      </div>

      {actionError && (
        <p className="mb-3 px-1 text-xs text-apricot">{actionError}</p>
      )}

      <div className="mb-3">
        <ResearchTip />
      </div>

      <div className="@container flex-1 min-h-0 overflow-y-auto mt-3">
        {activeTab === "saved" ? (
          // Same rule as the search grid: while the fetch is out, a skeleton.
          // "No saved ads yet" is a claim, and it must not be made before we know.
          savedLoading && savedAds.length === 0 ? (
            <ResearchSkeleton count={4} />
          ) : (
            <SavedLibrary
              rows={savedAds}
              onUnsave={handleUnsaveByRowId}
              onOpenAd={setSelectedAd}
            />
          )
        ) : (
          <>
            {loading && searchAds.length === 0 && <ResearchSkeleton />}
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
                  {"Meta doesn't share competitors' spend or results, so nothing here is ranked by how well it did. These are the closest matches for your keyword. How long an ad has run is the one public clue that it's working."}
                </p>

                <div className="mb-3 px-1">
                  <ResearchFilters
                    counts={counts}
                    mediaFilter={mediaFilter}
                    onMediaFilterChange={setMediaFilter}
                    sortBy={sortBy}
                    onSortChange={setSortBy}
                  />
                </div>

                {visibleAds.length === 0 ? (
                  <p className="text-sm text-slate/65 text-center mt-8 px-6 leading-relaxed">
                    {mediaFilter === "video"
                      ? "No video ads in these results yet."
                      : "No statics in these results yet."}
                    <br />
                    <span className="text-slate/50">Load more searches Meta for this format.</span>
                  </p>
                ) : (
                  <div ref={gridRef} className="grid grid-cols-1 @min-[360px]:grid-cols-2 @min-[520px]:grid-cols-3 @min-[860px]:grid-cols-4 gap-3">
                    {visibleAds.map((ad) => (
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
                )}
              </>
            )}
          </>
        )}
      </div>

      {activeTab === "search" && searchTerm && searchAds.length > 0 && (
        <div className="shrink-0 pt-3 mt-1 border-t border-slate/15">
          {/* The one control here that runs a real (paid) search, so it names
              the format it will go looking for rather than just saying "more". */}
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={loadingMore}
            className="w-full inline-flex items-center justify-center px-3 py-2 rounded-lg border border-slate/15 text-sm font-medium text-ink hover:bg-slate/5 active:bg-slate/10 disabled:opacity-50 disabled:cursor-default transition-colors"
          >
            {loadingMore
              ? "Searching…"
              : mediaFilter === "video"
                ? "Load more video"
                : mediaFilter === "static"
                  ? "Load more statics"
                  : "Load more"}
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
