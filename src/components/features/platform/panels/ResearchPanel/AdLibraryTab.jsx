"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import EmptyState from "@/components/ui/EmptyState/EmptyState";
import { Toast } from "@/components/ui";
import { revalidateAssets } from "@/hooks/brand/useAssets";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  useSavedCompetitorAds,
  saveCompetitorAd,
  unsaveCompetitorAd,
} from "@/hooks/research/useSavedCompetitorAds";
import { filterByMedia, mediaCounts, mediaFilterToApi } from "@/lib/ads/research/mediaKind";
import { AD_LIBRARY_DEFAULTS, withDefaults } from "@/lib/ads/research/adLibraryFilters";
import { sortResearchAds } from "@/lib/ads/research/sortResearchAds";
import AdLibrarySearch from "./AdLibrarySearch";
import ResearchTip from "./ResearchTip";
import ResearchSkeleton from "./ResearchSkeleton";
import ResearchFilters from "./ResearchFilters";
import CompetitorAdCard from "./CompetitorAdCard";
import CompetitorAdModal from "./CompetitorAdModal";

/** How long a filter burst is allowed to settle before it costs a search. */
const FILTER_SETTLE_MS = 450;

/**
 * The Ad Library tab: Meta's own Ad Library, driven by keyword.
 *
 * ⚠️ THIS IS THE WHOLE OF THE OLD ResearchPanel, MOVED UNCHANGED. Every behaviour
 * here — the per-conversation cache, the cursor-per-media-type paging, the
 * optimistic save that mirrors into the asset library — was the panel before it
 * grew a second tab, and the move was deliberately mechanical so nothing about it
 * had to be re-earned. Only two things left: the "Research" heading and the tab
 * bar, which belong to the shell in ResearchPanel.jsx.
 *
 * ⚠️ IT HAS ITS OWN SEARCH BOX NOW, WHICH IS THE ONE THING THE MOVE DID CHANGE.
 * Every ad on this tab used to arrive from chat, so a tab named "Ad Library"
 * opened on a grid with no way to search it. The box does what the name already
 * promised; the chat card still seeds the same state, and everything downstream
 * of it — the cache, the cursors, the persisted set — is untouched.
 *
 * ⚠️ IT IS A UTILITY, NOT THE PRODUCT. Everything on this tab is a view of a free
 * public tool the owner could open in another window, which is exactly why the
 * honest framing matters: Meta publishes no spend, impressions or click-through,
 * so nothing here is ranked by performance and the copy must never imply it is.
 * The deep read lives on the other tab.
 */
export default function AdLibraryTab({ openKey = 0, filters = AD_LIBRARY_DEFAULTS }) {
  const { panelData, openTick, activeConversationId } = useWorkspace();
  const { ads: savedAds, savedIds, mutate } = useSavedCompetitorAds();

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
  // What is in the box, and whether a keyword search is in flight. Separate from
  // `loading` (restoring a conversation's set) because a re-search has to hide
  // ads that ARE loaded — the old ones belong to the old keyword.
  const [queryInput, setQueryInput] = useState("");
  const [searching, setSearching] = useState(false);
  // Last failed save/unsave, shown under the header until the next attempt.
  const [actionError, setActionError] = useState(null);
  const [toast, setToast] = useState(null);
  // The meta_ad_id whose save/remove is in flight, so its bookmark can spin.
  const [savingId, setSavingId] = useState(null);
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

  /**
   * Durably persist the conversation's research set onto its research message so
   * it survives reload. Fire-and-forget: the session cache already reflects it.
   *
   * ⚠️ IT ONLY HAS SOMEWHERE TO WRITE IF BLOT HAS RUN RESEARCH IN THIS CHAT. The
   * route updates the latest message carrying `research_results` and creates
   * nothing — so a keyword typed into the box in a chat where Blot never
   * searched is held in session state and lost on reload. That is the honest
   * limit of persisting research ON a message: the panel would have to write a
   * message of its own into the transcript to fix it, which is a bigger decision
   * than a search box. The set survives panel closes, tab switches and chat
   * navigation; it does not survive a refresh.
   */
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

  /**
   * ⚠️ EVERY OPEN LANDS ON AN EMPTY BOX. The tab is kept mounted with its display
   * toggled, so without this it comes back showing the last keyword's ads — and a
   * search surface that opens on an old search makes dismissing it step one.
   *
   * ⚠️ IT CLEARS THE DISPLAY, NOT THE DATA. clearSearch would wipe the session
   * cache and the persisted set too, which would mean opening the panel silently
   * destroyed research the owner paid for. This decides only what is on screen;
   * switching to another chat and back still restores.
   *
   * ⚠️ UNLESS A CHAT CARD OPENED IT, AND DECLARATION ORDER DOES NOT SAVE THAT —
   * THE TWO ARE NOT IN THE SAME COMMIT. openKey is derived in an effect in the
   * PARENT, so it always lands one commit late: the card seeds its ads first,
   * then this fires and would clear them. "View competitor ads" would open on an
   * empty box.
   *
   * So the question this asks is "did THIS open carry a payload", answered by the
   * openTick the card effect last seeded at. Read through a ref, because taking
   * openTick as a dependency would clear on every tab switch (a tab switch passes
   * `{ tab }`, so it bumps). Consumed on read, or a plain reopen after a card
   * open would keep matching a tick that has not moved and never reset.
   */
  const openTickRef = useRef(openTick);
  openTickRef.current = openTick;
  const seededTickRef = useRef(null);
  useEffect(() => {
    if (!openKey) return;
    const cardOpenedThis = seededTickRef.current === openTickRef.current;
    seededTickRef.current = null;
    if (!cardOpenedThis) clearDisplay();
  }, [openKey, clearDisplay]);

  // A chat "View competitor ads" card opens the panel with a specific payload —
  // show it immediately (no DB round-trip) and cache it for this conversation.
  useEffect(() => {
    if (panelData?.ads && Array.isArray(panelData.ads)) {
      const media = panelData.mediaType || "ALL";
      // Claim this open, so the reset above leaves the payload alone.
      seededTickRef.current = openTickRef.current;
      setResearch({
        ads: panelData.ads,
        searchTerm: panelData.searchTerm,
        country: panelData.country,
        // Seed the cursor under the media type it was fetched with, so the first
        // "Load more" continues that search instead of restarting it.
        cursors: panelData.cursor ? { [media]: panelData.cursor } : {},
        searchMediaType: media,
      });
    }
  }, [openTick, panelData?.ads, panelData?.searchTerm, setResearch]);

  /**
   * What the grid is showing, mirrored into a ref.
   *
   * ⚠️ SO THE CONVERSATION EFFECT CAN READ IT WITHOUT DEPENDING ON IT. Listing
   * the ads as a dependency would re-run that effect on every appended page,
   * and the effect's whole job is to decide what to show when the CHAT changes.
   */
  const shownRef = useRef(null);
  shownRef.current = { ads: searchAds, searchTerm, country, cursors, searchMediaType };

  // The one place that decides what the panel shows for a conversation. On a
  // conversation change: restore from the session cache → else load the most
  // recent research from the DB → else empty. New chat (convId null) → empty.
  // prevConvRef starts undefined so the first mount loads (it never matches a
  // real id or null). The forConv guard drops results from a chat we left.
  const prevConvRef = useRef(undefined);
  useEffect(() => {
    const prev = prevConvRef.current;
    if (prev === convId) return;
    prevConvRef.current = convId;
    setSelectedAd(null);

    if (!convId) { clearDisplay(); setLoading(false); return; }

    /**
     * ⚠️ A SEARCH RUN BEFORE THE CHAT EXISTED BELONGS TO THE CHAT THAT APPEARS.
     * The box made this reachable for the first time: ads used to arrive only
     * from a chat card, which cannot exist without a conversation, so `prev` was
     * never null while anything was on screen. Now an owner can open a fresh
     * chat, search "merino wool", type one message — and the conversation id
     * arriving would have run the branch below and wiped a search they paid for.
     */
    if (prev === null && shownRef.current.ads.length) {
      const held = shownRef.current;
      cacheRef.current.set(convId, held);
      persistResearch(held.ads, held.cursors, held.searchMediaType);
      setLoading(false);
      return;
    }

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
  }, [convId, clearDisplay, setResearch, persistResearch]);

  /**
   * ⚠️ THE BOX FOLLOWS THE GRID, NOT THE OTHER WAY ROUND. Ads reach this tab from
   * three places — a chat card, a restored conversation, and the box itself — and
   * in the first two the owner never typed anything. An empty box over someone
   * else's results is a box that lies about what is on screen.
   *
   * It cannot clobber typing: searchTerm only moves when a search lands or a
   * conversation is restored, and at both of those moments the box is stale.
   */
  useEffect(() => {
    setQueryInput(searchTerm || "");
  }, [searchTerm]);

  /**
   * Run a keyword the owner typed.
   *
   * ⚠️ IT RESETS THE VIEW CONTROLS, because they describe the OLD result set. A
   * "video only" chip left on from the last search silently hides most of the new
   * one, and the sort is an order over ads that are gone.
   *
   * ⚠️ AND IT BANKS THE CURSOR UNDER "ALL", which is the media type the search
   * actually ran under. Load more reads cursors[media] and a cursor filed under
   * the wrong key pages a different result set — see the note on `cursors`.
   */
  const handleSearch = useCallback(async (term, opts = filtersRef.current) => {
    if (!term) return;
    const f = withDefaults(opts);
    /**
     * ⚠️ THE OLDER SEARCH IS ABORTED, NOT LEFT TO RACE. Filters can start one
     * while another is in flight, and today's provider takes anywhere from 3 to
     * 45 seconds — so without this the SLOWER response wins and the grid ends up
     * showing the filter set the owner moved away from.
     */
    searchAbortRef.current?.abort();
    const ctrl = new AbortController();
    searchAbortRef.current = ctrl;
    setSearching(true);
    setActionError(null);
    setSelectedAd(null);
    setMediaFilter("all");
    setSortBy("relevance");
    try {
      const qs = new URLSearchParams({ query: term, country: f.country });
      if (f.mediaType !== "ALL") qs.set("media_type", f.mediaType);
      if (f.status !== "ACTIVE") qs.set("status", f.status);
      const res = await fetch(`/api/research/search?${qs.toString()}`, { signal: ctrl.signal });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Search failed (HTTP ${res.status})`);

      const ads = data.ads || [];
      /**
       * ⚠️ THE CURSOR IS FILED UNDER THE MEDIA TYPE THE SEARCH RAN UNDER, not
       * always "ALL". A cursor belongs to the WHOLE param set, so a page taken
       * under a video-only search is not a position in the unfiltered results —
       * paging it from the wrong key returns a different corpus mid-scroll.
       */
      const nextCursors = { [f.mediaType]: data.cursor || null };
      // The term is kept even when nothing came back, so the empty state can name
      // what was searched instead of inviting a search that just happened.
      setResearch({
        ads, searchTerm: term, country: f.country, cursors: nextCursors, searchMediaType: f.mediaType,
      });
      persistResearch(ads, nextCursors, f.mediaType);
    } catch (err) {
      // An abort is this component replacing its own request, not a failure.
      if (err.name === "AbortError") return;
      console.error("[AdLibraryTab] search failed:", err.message);
      setActionError(err.message || "Couldn't run that search. Try again.");
    } finally {
      if (searchAbortRef.current === ctrl) setSearching(false);
    }
  }, [setResearch, persistResearch]);

  /**
   * Changing a filter re-runs the keyword under it.
   *
   * ⚠️ THESE ARE SEARCH TERMS, SO THERE IS NO "APPLY". Leaving the old grid on
   * screen under changed filters would show ads that do not match the controls
   * describing them, which is the one thing a filter must never do. It costs a
   * provider call, which is why the popover says so.
   *
   * ⚠️ SKIPPED WHEN THERE IS NOTHING SEARCHED, and on the first render. Filters
   * chosen before a keyword are just the parameters of the search about to be
   * typed — re-running here would search an empty string.
   */
  const searchAbortRef = useRef(null);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const searchTermRef = useRef(searchTerm);
  searchTermRef.current = searchTerm;
  const firstFilterPass = useRef(true);
  useEffect(() => {
    if (firstFilterPass.current) { firstFilterPass.current = false; return; }
    if (!searchTermRef.current) return;
    // ⚠️ A BEAT BEFORE FIRING, BECAUSE EVERY CLICK IN THAT POPOVER COSTS A SEARCH.
    // Country is ten options in a row: walking US → CA → GB to find the right one
    // is three provider calls without this, and the first two are already stale
    // by the time they land.
    const t = setTimeout(() => handleSearch(searchTermRef.current, filters), FILTER_SETTLE_MS);
    return () => clearTimeout(t);
  }, [filters, handleSearch]);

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
      // The card's icon spins for the duration. This is a real wait — the bytes
      // are pulled from Meta's CDN, copied into our bucket, and mirrored into the
      // asset library — so the honest sequence is: spinner while it runs, then
      // confirm what actually happened. Confirming on the click instead meant the
      // notice could promise the asset library before the mirror had run.
      setSavingId(ad.id);
      let mirrored = true;
      await mutate(
        async (current) => {
          const saved = await saveCompetitorAd({ meta_ad_id: ad.id, search_term: searchTerm, ad_data: ad });
          mirrored = saved?.__mirrored !== false;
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
      if (mirrored) {
        setToast("Saved to assets");
        // ⚠️ The row was written server-side, so the Assets panel's own SWR cache
        // knows nothing about it — without this, opening Assets showed a stale list
        // until a manual refresh. Same key the assets hook uses.
        revalidateAssets();
      } else {
        setActionError("Saved to your research, but this one has no still image we can store, so it won't appear in your assets to tag in chat.");
      }
    } catch (err) {
      console.error("[AdLibraryTab] save failed:", err.message);
      setActionError(err.message || "Couldn't save that ad. Try again.");
    } finally {
      setSavingId(null);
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
      setSavingId(metaAdId);
      await removeRowOptimistically(row.id);
      // Removing takes the asset back out of the library, so it needs the same
      // confirmation and the same cache refresh as saving — otherwise the Assets
      // panel keeps showing an ad the owner just removed.
      setToast("Removed from assets");
      revalidateAssets();
    } catch (err) {
      console.error("[AdLibraryTab] unsave failed:", err.message);
      setActionError(err.message || "Couldn't remove that ad. Try again.");
    } finally {
      setSavingId(null);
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
      // ⚠️ THE SAME ACTIVE STATUS AS THE SEARCH THIS IS CONTINUING. Paging under
      // the default would quietly drop back to live-only ads halfway down a grid
      // the owner had asked to include stopped ones in.
      const status = withDefaults(filtersRef.current).status;
      if (status !== "ACTIVE") qs.set("status", status);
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
      console.error("[AdLibraryTab] load more failed:", err.message);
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

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden">
      {/* ⚠️ THE BOX REPLACED A STRIP THAT REPEATED THE KEYWORD BACK AT YOU. With a
          field holding the term, a line underneath quoting the same term was the
          same word twice, and its "Clear results" is now the X inside the field.

          The panel's own heading moved up to the shell when this became a tab —
          a title repeated under a tab bar that already names the surface is one
          label too many.

          The saved-ads grid used to live behind a "Saved" toggle here. Saving now
          writes the ad into the asset library, so the Assets panel IS the saved
          view — a second place to look at the same ads was one surface too many,
          and it was the surface where they were NOT taggable. */}
      <div className="mb-3 px-1">
        <AdLibrarySearch
          value={queryInput}
          onChange={setQueryInput}
          onSubmit={handleSearch}
          onClear={clearSearch}
          searching={searching}
        />
      </div>

      {actionError && (
        <p className="mb-3 px-1 text-xs text-apricot">{actionError}</p>
      )}

      <div className="mb-3">
        <ResearchTip />
      </div>

      <div className="@container flex-1 min-h-0 overflow-y-auto mt-3">
        {(
          <>
            {/* A re-search hides the ads it is about to replace: they belong to
                the previous keyword, and leaving them under a spinner reads as
                results for the one being typed. */}
            {(searching || (loading && searchAds.length === 0)) && <ResearchSkeleton />}
            {!loading && !searching && searchAds.length === 0 && (
              <EmptyState
                icon={<MagnifyingGlassIcon className="w-10 h-10" />}
                /* ⚠️ A SEARCH THAT FOUND NOTHING IS NOT AN EMPTY TAB. Inviting a
                   search that just ran, and failed, reads as the box being
                   broken. Naming the keyword back says it worked and the Ad
                   Library holds nothing for it. */
                title={searchTerm ? `No ads for “${searchTerm}”` : "Search Meta's Ad Library"}
                description={
                  searchTerm
                    ? "Meta only matches whole words in an ad's text or a page's name. A shorter or more common keyword usually finds more."
                    : "Type what your competitors sell, or a brand name. You can also ask Blot in chat."
                }
              />
            )}
            {!searching && searchAds.length > 0 && (
              <>
                <p className="text-xs text-slate leading-relaxed mb-3 px-1">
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
                  <p className="text-sm text-slate text-center mt-8 px-6 leading-relaxed">
                    {mediaFilter === "video"
                      ? "No video ads in these results yet."
                      : "No statics in these results yet."}
                    <br />
                    <span className="text-slate">Load more searches Meta for this format.</span>
                  </p>
                ) : (
                  <div ref={gridRef} className="grid grid-cols-1 @min-[360px]:grid-cols-2 @min-[520px]:grid-cols-3 @min-[860px]:grid-cols-4 gap-3">
                    {visibleAds.map((ad) => (
                      <CompetitorAdCard
                        key={ad.id}
                        ad={ad}
                        saved={savedIds.has(ad.id)}
                        saving={savingId === ad.id}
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

      {searchTerm && searchAds.length > 0 && (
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
        saving={!!selectedAd && savingId === selectedAd.id}
        onToggleSave={toggleSelectedSave}
      />

      <Toast message={toast} isOpen={!!toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
