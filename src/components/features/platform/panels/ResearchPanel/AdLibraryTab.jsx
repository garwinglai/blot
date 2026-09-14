"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CursorArrowRaysIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import EmptyState from "@/components/ui/EmptyState/EmptyState";
import { Toast } from "@/components/ui";
import { COPY_LOCKED_NOTICE, useTutorialGate } from "@/components/features/tutorial/useTutorialGate";
import { revalidateAssets } from "@/hooks/brand/useAssets";
import { useBrandKit } from "@/hooks/brand/useBrandKit";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  useSavedCompetitorAds,
  saveCompetitorAd,
  unsaveCompetitorAd,
} from "@/hooks/research/useSavedCompetitorAds";
import { cardImageUrl, researchRefPayload } from "./media";
import { filterAds, formatCounts, formatToApiMedia } from "@/lib/ads/research/adFilters";
import { AD_LIBRARY_DEFAULTS, withDefaults } from "@/lib/ads/research/adLibraryFilters";
import { defaultSearchTerm } from "@/lib/ads/research/industrySearch";
import { researchCacheKey, researchViewLabel } from "@/lib/ads/research/researchView";
import { sortResearchAds } from "@/lib/ads/research/sortResearchAds";
import AdLibraryToolbar from "./AdLibraryToolbar";
import ResearchSkeleton from "./ResearchSkeleton";
import ResearchFilters from "./ResearchFilters";
import CompetitorAdCard from "./CompetitorAdCard";
import CompetitorAdModal from "./CompetitorAdModal";
import AdFlightOverlay from "@/components/features/platform/AdFlightOverlay";

/** How long a filter burst is allowed to settle before it costs a search. */
const FILTER_SETTLE_MS = 450;

/**
 * How early the next page starts loading, in pixels before the bottom.
 *
 * Far enough that a page lands before the reader arrives — the whole point of
 * preloading — and not so far that opening the panel immediately buys page two.
 */
const PRELOAD_MARGIN = "600px";

/**
 * How far the reader must have moved since the last auto-page before scrolling
 * may buy another one.
 *
 * ⚠️ This is the only bound on what scrolling can spend. Each page is a live
 * provider call (searchCache.js never serves paging), so the rule is one page per
 * scroll gesture, not one per intersection. Without it, a sentinel that never
 * leaves the viewport can page the whole library while the reader does nothing.
 *
 * 24px is under any real scroll to a new bottom and over macOS rubber-banding,
 * so honest scrolling never notices it exists.
 */
const SCROLL_NUDGE_PX = 24;

/**
 * The Ad Library tab: Meta's own Ad Library, driven by keyword.
 *
 * It opens with the box pre-filled with one word for what the owner sells and
 * has already run that search. A chat card seeds the same state. See
 * lib/ads/research/industrySearch.js.
 *
 * ⚠️ Meta publishes no spend, impressions or click-through, so nothing here is
 * ranked by performance and no copy may imply it is.
 */
export default function AdLibraryTab({
  openKey = 0, openWasReplay = false, filters = AD_LIBRARY_DEFAULTS, onFiltersChange,
}) {
  const {
    panelData, openTick, activeConversationId, setAdToCopy,
    // The workspace trail. recordView says "the owner just moved here"; landView
    // says "this is where the tab ended up on its own". viewReplay is back and
    // forward pushing a place the other way. See lib/workspace/panelTrail.
    recordView, landView, viewReplay,
  } = useWorkspace();
  const { ads: savedAds, savedIds, mutate } = useSavedCompetitorAds();
  // Read-only: the brand kit is where the opening industry comes from. Same SWR
  // key every other consumer uses, so this costs no extra request.
  const { business, loading: brandLoading } = useBrandKit();

  // Identity comes from the workspace (mirrors useConversations.currentId), NOT
  // useParams — new chat and replaceState-based switches don't update route
  // params, so useParams would go stale and bleed one chat's ads into another.
  // null = a fresh/unsaved chat → the panel shows empty.
  const convId = activeConversationId;
  const convIdRef = useRef(convId);
  convIdRef.current = convId;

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
  // Start loading when a saved set is about to be restored, so opening the panel
  // lands on a skeleton rather than a frame of the empty state. Effects run after
  // the first paint, so starting false would guarantee that frame. Nothing to
  // restore (a fresh chat, or a chat card that handed us its ads) starts false.
  const [loading, setLoading] = useState(
    () => !!activeConversationId && !panelData?.ads?.length,
  );
  const [loadingMore, setLoadingMore] = useState(false);
  // Whether a search is in flight. Separate from `loading` (restoring a
  // conversation's set) because a re-search has to hide ads that ARE loaded.
  const [searching, setSearching] = useState(false);
  /**
   * What is in the search box.
   *
   * ⚠️ Not part of clearDisplay. Opening the panel resets the grid, but a typed
   * phrase is a standing choice, and clearing it would bounce an owner studying an
   * adjacent market back to their own on every reopen.
   */
  const [query, setQuery] = useState("");
  /**
   * Which of the two questions the box is asking, and what is typed in the
   * business one. The mode is not part of clearDisplay either, for the same reason.
   */
  const [searchMode, setSearchMode] = useState("keyword");
  const [businessQuery, setBusinessQuery] = useState("");
  // The advertiser THIS result set came from. Null for a keyword search; see
  // setResearch for why it has to travel with the ads.
  const [searchPageId, setSearchPageId] = useState(null);
  // The clicked ad, mid-flight to the composer. Purely visual; see handleCopyAd.
  // Stable identity so the overlay's own effect does not re-measure every render.
  const [flight, setFlight] = useState(null);
  const clearFlight = useCallback(() => setFlight(null), []);
  /**
   * The ad open in the detail modal, or null.
   *
   * ⚠️ It holds the ad, not an id. The grid re-sorts, re-filters and pages under
   * it, so resolving an id on every render could empty the modal mid-read.
   */
  const [detailAd, setDetailAd] = useState(null);
  const closeDetail = useCallback(() => setDetailAd(null), []);
  // Last failed save/unsave, shown under the header until the next attempt.
  const [actionError, setActionError] = useState(null);
  const [toast, setToast] = useState(null);
  // Copy-to-chat is refused while the welcome tutorial holds the composer shut.
  // `locked` rather than the hook's own toast: this panel already owns one, and
  // two `fixed top-6` notices would stack.
  const { locked: copyLocked } = useTutorialGate();
  // The meta_ad_id whose save/remove is in flight, so its bookmark can spin.
  const [savingId, setSavingId] = useState(null);
  // View-only controls: all three are free and never hit the network. Format and
  // running time narrow what's loaded; the sort reorders it. Relevance is the
  // load order. Status is NOT here — it is a provider parameter, so it lives on
  // `filters` with country and changing it runs a new search.
  const [format, setFormat] = useState("all");
  const [maxDays, setMaxDays] = useState("any");
  const [sortBy, setSortBy] = useState("relevance");
  /**
   * The provider returned no cursor, so there is genuinely nothing behind this
   * page. Scrolling stops buying, and the footer says so rather than leaving the
   * reader waiting at a bottom that will never move.
   */
  const [exhausted, setExhausted] = useState(false);

  // Per-conversation research, kept for the session so returning to a chat shows
  // its results, including paged ads. The panel is a
  // persistent panel (mounted once), so this Map survives navigation. The DB
  // (/api/research/latest) is the cross-reload baseline.
  // Map<convId, { ads, searchTerm, pageId, country, cursors, searchMediaType }>.
  const cacheRef = useRef(new Map());

  /**
   * Every result set this session has already paid for, keyed by the search that
   * bought it. Map<researchCacheKey, { ads, searchTerm, pageId, country, cursors,
   * searchMediaType }>.
   *
   * ⚠️ This is what makes Back free. Every trail entry is a search already run,
   * so without it walking back would buy each search again (a provider call of 3
   * to 45 seconds each).
   *
   * Session-only on purpose: the Ad Library moves, so a refresh starts clean.
   *
   * It does not duplicate lib/ads/research/searchCache.js. That cache is
   * server-side and covers first pages only. This one holds what is on this
   * owner's screen, pages included, so a replayed step comes back as far down as
   * the owner had scrolled.
   */
  const searchCacheRef = useRef(new Map());
  // Enough for a long session's worth of trail (MAX_TRAIL is 20) with room for
  // the filter flipping around it. Oldest out first — a Map iterates in
  // insertion order, so the first key is the least recently added.
  const CACHE_LIMIT = 40;
  const cacheSearch = useCallback((key, set) => {
    const m = searchCacheRef.current;
    m.delete(key);
    m.set(key, set);
    if (m.size > CACHE_LIMIT) m.delete(m.keys().next().value);
  }, []);

  // Write-through: keep React state and the conversation's cache entry in sync.
  const setResearch = useCallback((s) => {
    const next = {
      ads: s.ads || [],
      searchTerm: s.searchTerm ?? null,
      // ⚠️ Which question these ads answer travels with them. An advertiser set is
      // paged by page id and a keyword set by its phrase. Paging with the wrong one
      // appends a different corpus mid-scroll.
      pageId: s.pageId ?? null,
      country: s.country || "US",
      cursors: s.cursors || {},
      searchMediaType: s.searchMediaType || "ALL",
    };
    setSearchAds(next.ads);
    setSearchTerm(next.searchTerm);
    setSearchPageId(next.pageId);
    setCountry(next.country);
    setCursors(next.cursors);
    setSearchMediaType(next.searchMediaType);
    if (convIdRef.current) cacheRef.current.set(convIdRef.current, next);
  }, []);

  const clearDisplay = useCallback(() => {
    setSearchAds([]);
    setSearchTerm(null);
    setSearchPageId(null);
    setCursors({});
    setSearchMediaType("ALL");
    setFormat("all");
    setMaxDays("any");
    setSortBy("relevance");
    setExhausted(false);
  }, []);

  /**
   * ═══ THE WORKSPACE TRAIL ═══════════════════════════════════════════════════
   *
   * Back and forward walk PLACES, and a place includes what this tab is showing
   * — so a second search is a second place, and Back returns to the first one.
   * Three pieces: compose the view, publish it, replay one.
   *
   * ⚠️ The view is published from the handlers, not from an effect watching state.
   * One action can cause several state changes (a keyword submit resets view
   * controls, then lands a search later), and an effect would record each as a
   * step. Handlers record the ask. The opening search, a conversation restoring
   * and a replay landing all land instead, and a land is not a step.
   *
   * ⚠️ This block must stay above the conversation effect. A useCallback named in
   * an effect's dependency array is read during render, so declaring it after its
   * first use is a TDZ crash on first paint.
   */
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const searchTermRef = useRef(searchTerm);
  searchTermRef.current = searchTerm;
  const searchModeRef = useRef(searchMode);
  searchModeRef.current = searchMode;
  const searchPageIdRef = useRef(searchPageId);
  searchPageIdRef.current = searchPageId;
  const formatRef = useRef(format);
  formatRef.current = format;
  const maxDaysRef = useRef(maxDays);
  maxDaysRef.current = maxDays;
  const sortByRef = useRef(sortBy);
  sortByRef.current = sortBy;

  /**
   * The view for a set of committed choices — whatever is on screen now, with
   * `patch` laid over it.
   *
   * Read entirely through refs so this never has to be rebuilt, and so a handler
   * firing mid-search composes from what is true at the click rather than from
   * whatever a stale closure captured. Callers that publish state they have just
   * set must pass it in `patch`: React has not flushed it into the refs yet.
   */
  const composeView = useCallback((patch = {}) => {
    const f = withDefaults(filtersRef.current);
    const next = {
      mode: searchModeRef.current,
      term: searchTermRef.current || "",
      pageId: searchPageIdRef.current || "",
      country: f.country,
      status: f.status,
      format: formatRef.current,
      maxDays: maxDaysRef.current,
      sortBy: sortByRef.current,
      ...patch,
    };
    return { ...next, label: researchViewLabel(next) };
  }, []);

  const recordSearchView = useCallback((patch) => {
    recordView("research", composeView(patch));
  }, [recordView, composeView]);
  const landSearchView = useCallback((patch) => {
    landView("research", composeView(patch));
  }, [landView, composeView]);
  // Nothing is searched here. A null view is a real place — it is what the tab
  // looks like before anyone has asked it anything — and replaying one empties
  // the grid.
  const landEmptyView = useCallback(() => landView("research", null), [landView]);

  /**
   * The country/status a REPLAY pushed up to the shell, waiting to come back
   * down as a new `filters` prop.
   *
   * ⚠️ Country and status live on the shell, so a replay hands them up and the
   * settle effect sees the same change a manual pick causes. Matching on the
   * values, not a timer, tells them apart: a change carrying the pair the replay
   * sent is its echo, and an echo is not a step.
   */
  const pendingReplayFiltersRef = useRef(null);

  /**
   * Durably persist the conversation's research set onto its research message so
   * it survives reload. Fire-and-forget: the session cache already reflects it.
   *
   * ⚠️ It only has somewhere to write if Blot has run research in this chat. The
   * route updates the latest message carrying `research_results` and creates
   * nothing, so a search in a chat where Blot never searched lives only in
   * session state and is lost on reload.
   */
  const persistResearch = useCallback((ads, nextCursors, mediaType, pageId = null) => {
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
        // ⚠️ Without this, a restored advertiser set pages by the brand's name and
        // appends whoever else mentions it.
        page_id: pageId,
      }),
    }).catch(() => {});
  }, []);

  /**
   * ⚠️ Every open lands on an empty grid. The tab stays mounted with its display
   * toggled, so without this it would show the last search's ads. The empty grid
   * is also what arms the auto-search to re-run the box's term.
   *
   * ⚠️ It clears the display, not the data. The session cache and persisted set
   * survive, so switching chats still restores.
   *
   * ⚠️ Except when a chat card opened it. openKey is derived in the parent's
   * effect, so it lands one commit after the card seeds its ads. The check is
   * whether this open's openTick matches the one the card seeded at, read through
   * a ref (openTick as a dependency would clear on every tab switch) and consumed
   * on read so a later plain reopen still resets.
   *
   * ⚠️ And not when Back or Forward opened it: the replay restores the grid a
   * commit earlier. ResearchPanel decides `openWasReplay`.
   */
  const openTickRef = useRef(openTick);
  openTickRef.current = openTick;
  const seededTickRef = useRef(null);
  useEffect(() => {
    if (!openKey) return;
    const cardOpenedThis = seededTickRef.current === openTickRef.current;
    seededTickRef.current = null;
    if (!cardOpenedThis && !openWasReplay) clearDisplay();
  }, [openKey, openWasReplay, clearDisplay]);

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
        // page load continues that search instead of restarting it.
        cursors: panelData.cursor ? { [media]: panelData.cursor } : {},
        searchMediaType: media,
      });
    }
  }, [openTick, panelData?.ads, panelData?.searchTerm, setResearch]);

  /**
   * What the grid is showing, mirrored into a ref so the conversation effect can
   * read it without re-running on every appended page.
   */
  const shownRef = useRef(null);
  shownRef.current = { ads: searchAds, searchTerm, pageId: searchPageId, country, cursors, searchMediaType };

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

    if (!convId) { clearDisplay(); landEmptyView(); setLoading(false); return; }

    // ⚠️ A search run before the chat existed belongs to the chat that appears.
    // Otherwise the new conversation id runs the branch below and wipes a search
    // the owner paid for.
    if (prev === null && shownRef.current.ads.length) {
      const held = shownRef.current;
      cacheRef.current.set(convId, held);
      persistResearch(held.ads, held.cursors, held.searchMediaType, held.pageId);
      setLoading(false);
      return;
    }

    const cachedAds = cacheRef.current.get(convId);
    if (cachedAds) {
      setSearchAds(cachedAds.ads || []);
      setSearchTerm(cachedAds.searchTerm ?? null);
      setSearchPageId(cachedAds.pageId ?? null);
      setCountry(cachedAds.country || "US");
      setCursors(cachedAds.cursors || {});
      setSearchMediaType(cachedAds.searchMediaType || "ALL");
      setFormat("all");
      setMaxDays("any");
      setSortBy("relevance");
      // Switching chats already stacked its own step; this is only telling the
      // trail what that chat's Ad Library turned out to be showing, so the next
      // search here has the right place to come back to.
      landSearchView({
        mode: cachedAds.pageId ? "business" : "keyword",
        term: cachedAds.searchTerm || "",
        pageId: cachedAds.pageId || "",
        country: cachedAds.country || "US",
        format: "all",
        maxDays: "any",
        sortBy: "relevance",
      });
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
            pageId: research.page_id ?? null,
            country: research.country,
            // Rows carry either `cursors` or a single `cursor`, which belongs to
            // whatever media type that row searched.
            cursors: research.cursors || (research.cursor ? { [media]: research.cursor } : {}),
            searchMediaType: media,
          });
          landSearchView({
            mode: research.page_id ? "business" : "keyword",
            term: research.search_term || "",
            pageId: research.page_id || "",
            country: research.country || "US",
            format: "all",
            maxDays: "any",
            sortBy: "relevance",
          });
        } else {
          clearDisplay();
          landEmptyView();
          cacheRef.current.set(forConv, {
            ads: [], searchTerm: null, pageId: null, country: "US", cursors: {}, searchMediaType: "ALL",
          });
        }
      })
      .catch(() => {})
      .finally(() => { if (forConv === convIdRef.current) setLoading(false); });
  }, [convId, clearDisplay, setResearch, persistResearch, landSearchView, landEmptyView]);

  /**
   * The box opens holding a word for what the owner sells — "saas", "pet store"
   * — so the tab has already searched something real by the time they look at it.
   *
   * ⚠️ `|| cur`, not a plain assignment. The brand kit arrives from SWR and can
   * land after the owner has typed, and a plain set would overwrite them.
   *
   * Null when the brand kit has no industry yet, or carries a label the term map
   * does not know. The box then opens empty.
   */
  const defaultTerm = defaultSearchTerm(business?.industry);
  useEffect(() => {
    if (defaultTerm) setQuery((cur) => cur || defaultTerm);
  }, [defaultTerm]);

  /**
   * Run a search — a keyword, or everything one advertiser is running.
   *
   * ⚠️ A pageId makes the term a label, not a query. The provider is asked for
   * that page's library. Searching a brand's name would return whoever else
   * mentions them.
   *
   * ⚠️ A pageId forces media "ALL", because the advertiser endpoint has no media
   * filter. The cursor is banked under the media type the search actually ran
   * under, since paging reads cursors[media] and the wrong key pages a different
   * result set.
   *
   * ⚠️ It does not reset the view controls. Status and country re-run the same
   * search with one parameter changed, so a reset here would throw away filters
   * the owner just set. A new subject (handleSubmitQuery, clearDisplay) resets them.
   */
  const handleSearch = useCallback(async (term, opts = filtersRef.current, pageId = null) => {
    if (!term) return;
    const f = withDefaults(opts);
    const media = pageId ? "ALL" : f.mediaType;
    // ⚠️ Abort the older search rather than let it race. The provider takes 3 to
    // 45 seconds, so otherwise the slower response wins and shows stale filters.
    searchAbortRef.current?.abort();

    // The cache is checked here, before any spinner, so every caller (Back,
    // Forward, a filter flipped back, a chat card) gets a hit on the same frame.
    const key = researchCacheKey({ term, pageId, country: f.country, status: f.status, media });
    const hit = searchCacheRef.current.get(key);
    if (hit) {
      searchAbortRef.current = null;
      setSearching(false);
      setActionError(null);
      setExhausted(false);
      lastAutoTopRef.current = null;
      setResearch(hit);
      // Re-mark it as the freshest entry so a set the owner keeps returning to
      // is the last thing evicted.
      cacheSearch(key, hit);
      return;
    }

    const ctrl = new AbortController();
    searchAbortRef.current = ctrl;
    setSearching(true);
    setActionError(null);
    // Paging belongs to a result set, not to the view. A new search — including
    // a status or country change — is a new set, so "there is nothing left"
    // stops being true and the scroll owes no distance against the old wall.
    setExhausted(false);
    lastAutoTopRef.current = null;
    try {
      const qs = new URLSearchParams(
        pageId ? { pageId, country: f.country } : { query: term, country: f.country },
      );
      if (media !== "ALL") qs.set("media_type", media);
      if (f.status !== "ACTIVE") qs.set("status", f.status);
      const res = await fetch(`/api/research/search?${qs.toString()}`, { signal: ctrl.signal });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Search failed (HTTP ${res.status})`);

      const ads = data.ads || [];
      // ⚠️ Filed under the media type the search ran under. A cursor belongs to the
      // whole param set, so paging from the wrong key returns a different corpus.
      const nextCursors = { [media]: data.cursor || null };
      // The term is kept even when nothing came back, so the empty state can name
      // what was searched instead of inviting a search that just happened.
      const set = {
        ads, searchTerm: term, pageId, country: f.country, cursors: nextCursors, searchMediaType: media,
      };
      setResearch(set);
      // An empty result is cached too. "Meta has nothing for this phrase" is an
      // answer, and buying it twice is wasted money.
      cacheSearch(key, set);
      persistResearch(ads, nextCursors, media, pageId);
    } catch (err) {
      // An abort is this component replacing its own request, not a failure.
      if (err.name === "AbortError") return;
      console.error("[AdLibraryTab] search failed:", err.message);
      setActionError(err.message || "Couldn't run that search. Try again.");
    } finally {
      if (searchAbortRef.current === ctrl) setSearching(false);
    }
  }, [setResearch, persistResearch, cacheSearch]);

  /**
   * Changing a filter re-runs the keyword under it. There is no "apply": an old
   * grid under changed filters would show ads that do not match the controls. It
   * costs a provider call, which is why the popover says so.
   *
   * Skipped on the first render and when nothing has been searched yet.
   */
  const searchAbortRef = useRef(null);
  const firstFilterPass = useRef(true);
  useEffect(() => {
    if (firstFilterPass.current) { firstFilterPass.current = false; return; }
    if (!searchTermRef.current) return;
    const f = withDefaults(filters);
    const echo = pendingReplayFiltersRef.current;
    if (echo && echo.country === f.country && echo.status === f.status) {
      pendingReplayFiltersRef.current = null;
    } else {
      // Changing a search parameter is a move — it is a different result set,
      // bought with a different provider call.
      recordSearchView({ country: f.country, status: f.status });
    }
    // ⚠️ Let a burst of clicks settle first, because every filter change costs a
    // provider call and the intermediate ones would already be stale.
    const t = setTimeout(() => handleSearch(searchTermRef.current, filters), FILTER_SETTLE_MS);
    return () => clearTimeout(t);
  }, [filters, handleSearch, recordSearchView]);

  /**
   * A submitted phrase is a new subject, so it resets the view controls, which
   * describe the old result set. Status and country do not reset them, see
   * handleSearch.
   */
  const handleSubmitQuery = useCallback((term) => {
    setFormat("all");
    setMaxDays("any");
    setSortBy("relevance");
    // Recorded from the ask, before the search runs. An empty result is still a
    // place the owner went, and replaying it must reproduce the empty grid.
    recordSearchView({
      mode: "keyword", term, pageId: "", format: "all", maxDays: "any", sortBy: "relevance",
    });
    handleSearch(term);
  }, [handleSearch, recordSearchView]);

  /**
   * "Copy this ad" sends it to the composer, with the ask already written.
   *
   * Reached by explicit buttons ("Copy ad" on the card's hover, "Copy this ad" in
   * CompetitorAdModal), not the card's click, because it rewrites the composer
   * and opens the product picker. Both pass a rect for the flight.
   *
   * It hands over a URL to fetch, in the same payload the drag path builds, so
   * both land in useChatInputDrop. Meta's creative urls are signed and expire, so
   * the composer re-hosts the bytes.
   *
   * An ad with no still image has nothing to copy.
   */
  const handleCopyAd = useCallback((ad, rect) => {
    // ⚠️ The tutorial lock is checked first, before the flight, so an ad never
    // flies to a composer that will refuse it. It uses the toast, not
    // `actionError`, because nothing is wrong with the ad.
    if (copyLocked) {
      setToast(COPY_LOCKED_NOTICE);
      return;
    }
    if (!ad?.creative_image_url) {
      setActionError("That ad has no still image to copy. Open it on Meta to see the creative.");
      return;
    }
    setActionError(null);

    /**
     * ⚠️ The flight is cosmetic. It shows where the ad went, starts before the
     * attach and depends on nothing it returns, so a missing rect or reduced
     * motion still copies.
     *
     * ⚠️ The caller measures the rect on the click. The card sits in a live
     * masonry and the modal is about to be dismissed, so a later read is wrong.
     */
    const stillMoves = typeof window !== "undefined"
      && !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (rect && stillMoves) {
      setFlight({
        key: `${ad.id}:${Date.now()}`,
        src: cardImageUrl(ad),
        from: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
      });
    }
    // The thumb goes along as the preview: the card is drawing that exact image
    // right now, so the composer's row paints from cache in the same frame while
    // the full-resolution original is stored behind it.
    setAdToCopy(researchRefPayload(ad.id, ad.creative_image_url, ad.page_name, cardImageUrl(ad)));
  }, [copyLocked, setAdToCopy]);

  /**
   * Read everything one advertiser is running.
   *
   * ⚠️ By page id, never by name. A name searched as a keyword returns only the
   * ads whose text contains it, including other brands mentioning it. A card
   * already carries the page id, and the business box resolves one.
   */
  const handlePickBusiness = useCallback(({ page_id: pageId, page_name: name }) => {
    if (!pageId) return;
    setSearchMode("business");
    setBusinessQuery(name || "");
    setFormat("all");
    setMaxDays("any");
    setSortBy("relevance");
    const term = name || "This advertiser";
    recordSearchView({
      mode: "business", term, pageId, format: "all", maxDays: "any", sortBy: "relevance",
    });
    handleSearch(term, filtersRef.current, pageId);
  }, [handleSearch, recordSearchView]);

  /** One good ad is a reason to see the rest of what that advertiser runs. */
  const handleSearchBrand = useCallback((ad) => {
    if (!ad?.page_id) return;
    handlePickBusiness({ page_id: ad.page_id, page_name: ad.page_name });
  }, [handlePickBusiness]);

  // ⚠️ Switching mode does not search. The business box holds a name not yet
  // resolved to a page, so running on the switch would ask the wrong question.
  const handleModeChange = useCallback((next) => setSearchMode(next), []);

  /**
   * Status is the one toolbar control that spends money.
   *
   * ⚠️ It writes to the shell's filters and lets the settle effect above run the
   * search. Also searching here would buy two paid searches for one click.
   */
  const handleStatusChange = useCallback((status) => {
    onFiltersChange?.({ ...withDefaults(filtersRef.current), status });
  }, [onFiltersChange]);

  /**
   * The three free controls, wrapped so each one is a step. Format, running time
   * and sort never touch the network, but they change what is on screen, which is
   * what Back walks. Replaying one is free.
   */
  const handleFormatChange = useCallback((next) => {
    setFormat(next);
    recordSearchView({ format: next });
  }, [recordSearchView]);

  const handleMaxDaysChange = useCallback((next) => {
    setMaxDays(next);
    recordSearchView({ maxDays: next });
  }, [recordSearchView]);

  const handleSortChange = useCallback((next) => {
    setSortBy(next);
    recordSearchView({ sortBy: next });
  }, [recordSearchView]);

  /**
   * Back and forward, landing a place this tab recorded earlier.
   *
   * It replays the ask and lets handleSearch answer it, usually from the result
   * cache on the same frame. If the entry was evicted, the owner gets a fresh
   * answer rather than a stale snapshot.
   *
   * ⚠️ Country and status go up to the shell via onFiltersChange, and the settle
   * effect runs the search. Searching here too would fire two searches for one
   * step. pendingReplayFiltersRef marks the change as this replay's echo.
   *
   * viewReplay is the workspace's single channel, so a replay for another panel
   * is ignored, but its seq is still banked first.
   */
  const replaySeqRef = useRef(viewReplay?.seq ?? 0);
  useEffect(() => {
    const seq = viewReplay?.seq ?? 0;
    if (seq === replaySeqRef.current) return;
    replaySeqRef.current = seq;
    if (viewReplay.panel !== "research") return;

    const v = viewReplay.view;
    if (!v) {
      // A place from before anything was searched here, so empty the grid.
      clearDisplay();
      return;
    }

    setSearchMode(v.mode || "keyword");
    if (v.mode === "business") setBusinessQuery(v.term || "");
    else setQuery(v.term || "");
    setFormat(v.format || "all");
    setMaxDays(v.maxDays || "any");
    setSortBy(v.sortBy || "relevance");

    const f = withDefaults(filtersRef.current);
    const wantsFilters = v.country !== f.country || v.status !== f.status;
    if (wantsFilters) {
      pendingReplayFiltersRef.current = { country: v.country, status: v.status };
      onFiltersChange?.({ ...f, country: v.country, status: v.status });
      return; // the settle effect runs the search under the new filters
    }
    if (v.term) handleSearch(v.term, f, v.pageId || null);
    else clearDisplay();
  }, [viewReplay, handleSearch, clearDisplay, onFiltersChange]);

  /**
   * The tab searches itself on arrival, so it is never an empty grid.
   *
   * ⚠️ Only when nothing is already on screen, checked three ways. A chat card's
   * payload arrives in the same commit as the open, while `searchAds` is still
   * empty, so panelData is checked or the card races its own search. A restored
   * conversation arrives a fetch later (`loading`). A search that found nothing
   * sets searchTerm with no ads.
   *
   * ⚠️ The attempt is marked, not the success. A failed search leaves exactly the
   * state this effect fires on, so marking on success would retry forever at a
   * provider call each time.
   *
   * Keyed on the conversation as well as the open, because switching chats
   * empties the grid without reopening the panel.
   *
   * ⚠️ It reads the box through a ref. Depending on `query` would fire a paid
   * search on every keystroke of a typed phrase.
   */
  const queryRef = useRef(query);
  queryRef.current = query;
  const autoRanRef = useRef(null);
  useEffect(() => {
    if (!openKey || !defaultTerm) return;
    if (loading || searching) return;
    if (searchAds.length || searchTerm) return;
    if (panelData?.ads?.length) return;
    const term = (queryRef.current || defaultTerm).trim();
    if (!term) return;
    const runKey = `${openKey}:${convId ?? "new"}`;
    if (autoRanRef.current === runKey) return;
    autoRanRef.current = runKey;
    // ⚠️ Landed, not recorded: the owner did not do this. Recording would stack a
    // Back step for merely opening the panel.
    landSearchView({
      mode: "keyword", term, pageId: "", format: "all", maxDays: "any", sortBy: "relevance",
    });
    handleSearch(term);
  }, [
    openKey, convId, defaultTerm, loading, searching,
    searchAds.length, searchTerm, panelData?.ads?.length, handleSearch, landSearchView,
  ]);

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
      // The card's icon spins for the duration. The bytes are pulled from Meta's
      // CDN, copied into our bucket and mirrored into the asset library, so the
      // toast confirms only after the save reports what actually happened.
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
        setToast("Saved to My creatives");
        // ⚠️ The row was written server-side, so the Assets panel's SWR cache
        // knows nothing about it until revalidated. Same key the assets hook uses.
        revalidateAssets();
      } else {
        setActionError("Saved to your research, but this one has no still image we can store, so it won't appear in My creatives to tag in chat.");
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
      // confirmation and assets cache refresh as saving.
      setToast("Removed from My creatives");
      revalidateAssets();
    } catch (err) {
      console.error("[AdLibraryTab] unsave failed:", err.message);
      setActionError(err.message || "Couldn't remove that ad. Try again.");
    } finally {
      setSavingId(null);
    }
  };

  // Paging uses the ACTIVE format, so more video brings more video rather than
  // another mixed page.
  //
  // "All" pages whatever the original search covered — if Blot searched video,
  // "all" here still means that video search, not a fresh unfiltered one.
  //
  // Carousel pages the unfiltered search, because Meta has no carousel bucket
  // (see formatToApiMedia).
  //
  // ⚠️ An advertiser set always pages unfiltered, because the advertiser endpoint
  // takes no media type. The cursor would otherwise be filed under a key nothing
  // fetched.
  const loadMoreApiMedia = searchPageId
    ? "ALL"
    : format === "all" ? searchMediaType : formatToApiMedia(format);

  const handleLoadMore = async () => {
    if ((!searchTerm && !searchPageId) || loadingMore) return;
    setLoadingMore(true);
    setActionError(null);
    try {
      // ⚠️ Page the same subject the grid came from. An advertiser set continued by
      // name appends whoever else mentions that brand.
      const qs = new URLSearchParams(
        searchPageId ? { pageId: searchPageId, country } : { query: searchTerm, country },
      );
      if (loadMoreApiMedia !== "ALL") qs.set("media_type", loadMoreApiMedia);
      // ⚠️ Same status as the search being continued. Paging under the default
      // would drop back to live-only ads mid-grid.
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

      // ⚠️ Only a missing cursor proves there is nothing left. A page can come back
      // entirely duplicate while more pages exist behind it.
      if (!data.cursor) setExhausted(true);
      if (!fresh.length) {
        // Bank the cursor so the next attempt moves forward instead of buying
        // this same page again.
        setCursors(nextCursors);
        if (data.cursor) {
          setActionError("That page was ads you've already seen. Keep scrolling to go further.");
        }
        return;
      }
      const combined = [...searchAds, ...fresh];
      const set = {
        ads: combined, searchTerm, pageId: searchPageId, country, cursors: nextCursors, searchMediaType,
      };
      setResearch(set);
      // ⚠️ The paged set replaces what the cache held for this search, or stepping
      // away and back would serve only the first page. The key is the search's,
      // and the status must come from the same place the request did.
      cacheSearch(
        researchCacheKey({
          term: searchTerm,
          pageId: searchPageId,
          country,
          status: withDefaults(filtersRef.current).status,
          media: searchMediaType,
        }),
        set,
      );
      persistResearch(combined, nextCursors, searchMediaType, searchPageId); // survive reload
    } catch (err) {
      console.error("[AdLibraryTab] load more failed:", err.message);
      setActionError(err.message || "Couldn't load more ads. Try again.");
    } finally {
      setLoadingMore(false);
    }
  };

  // What the grid actually renders: the loaded set narrowed by format and how
  // long each ad has run, then reordered. All pure view operations over ads we
  // already paid for.
  const counts = formatCounts(searchAds);
  const visibleAds = sortResearchAds(filterAds(searchAds, { format, maxDays }), sortBy);

  /**
   * What the owner filtered to, said back to them when it matched nothing.
   *
   * Names both filters, not just the first one set, so the owner widens the
   * right control.
   */
  const formatWord = { image: "images", video: "video ads", carousel: "carousels" }[format] || "ads";
  const emptyFilterLabel = maxDays === "any"
    ? formatWord
    : `${formatWord} running under ${maxDays} days`;

  /**
   * How much is on screen, and how much was paid for.
   *
   * Two numbers whenever a filter is on, because one count over a narrowed grid
   * reads as everything the search found. Page size varies (rankCompetitorAds
   * collapses repeated creatives), so the loaded ads are counted.
   */
  const hasResults = !!searchTerm && searchAds.length > 0;
  const countLine = visibleAds.length === searchAds.length
    ? `${searchAds.length} ${searchAds.length === 1 ? "ad" : "ads"} loaded`
    : `Showing ${visibleAds.length} of ${searchAds.length} loaded`;

  /**
   * Buy the next page a little before the reader reaches the bottom. Scrolling is
   * the only way to page.
   *
   * ⚠️ Every guard here is a guard on spending. The reader must have moved since
   * the last auto-page (SCROLL_NUDGE_PX), so a sentinel that never leaves the
   * viewport buys one page and then waits for a human.
   *
   * ⚠️ Read through refs, not deps. handleLoadMore is rebuilt every render, and an
   * observer rebuilt mid-scroll re-fires on an element already in view, buying a
   * second page for the same scroll.
   */
  const scrollRef = useRef(null);
  const sentinelRef = useRef(null);
  const lastAutoTopRef = useRef(null);
  const autoStateRef = useRef(null);
  autoStateRef.current = { loadingMore, exhausted, searching, run: handleLoadMore };
  useEffect(() => {
    const el = sentinelRef.current;
    const root = scrollRef.current;
    if (!el || !root || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      const s = autoStateRef.current;
      if (s.loadingMore || s.searching || s.exhausted) return;
      const top = root.scrollTop;
      const since = lastAutoTopRef.current;
      if (since !== null && Math.abs(top - since) < SCROLL_NUDGE_PX) return;
      lastAutoTopRef.current = top;
      s.run();
    }, { root, rootMargin: PRELOAD_MARGIN });
    io.observe(el);
    return () => io.disconnect();
    // ⚠️ `searching` is a dependency because the sentinel unmounts with the wall.
    // A re-search mounts a fresh sentinel, and an observer holding the detached
    // one silently stops preloading.
  }, [hasResults, searching]);

  // Unified favorite toggle for the detail modal — one control where the card
  // has two, reading savedIds as the source of truth so the modal and the card
  // behind it can never disagree about whether an ad is saved.
  const handleToggleSaveDetail = () => {
    if (!detailAd) return;
    savedIds.has(detailAd.id) ? handleUnsaveByMetaId(detailAd.id) : handleSave(detailAd);
  };

  /**
   * A search we are about to run, which is not the same as an empty tab.
   *
   * The default term comes from the brand kit over SWR, so until it answers the
   * grid is empty with a search on its way. This holds the skeleton instead of
   * flashing the empty state.
   *
   * A brand with no industry at all resolves to false here, and the empty state
   * is then the right answer — nobody is about to search anything.
   */
  const arriving = brandLoading && !searchTerm;

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden">
      {/* Saved ads have no view here. Saving writes the ad into the asset
          library, where it is taggable in chat. */}
      <div className="mb-3 px-1">
        <AdLibraryToolbar
          mode={searchMode}
          onModeChange={handleModeChange}
          query={query}
          onQueryChange={setQuery}
          onSubmit={handleSubmitQuery}
          searching={searching}
          business={businessQuery}
          onBusinessChange={setBusinessQuery}
          onPickBusiness={handlePickBusiness}
          format={format}
          onFormatChange={handleFormatChange}
          formatCounts={counts}
          maxDays={maxDays}
          onMaxDaysChange={handleMaxDaysChange}
          status={withDefaults(filters).status}
          onStatusChange={handleStatusChange}
        />
      </div>

      {actionError && (
        <p className="mb-3 px-1 text-xs text-apricot">{actionError}</p>
      )}

      {/* One row: what you are looking at and how it is ordered. The sort shows
          only once there is something to order. */}
      <div className="mb-3 flex items-center justify-between gap-2 px-1">
        {/* The only cue that the cards have actions, so it is drawn as an
            instruction in ink with the cursor glyph. It names both hover actions,
            which stay invisible until the pointer is over a card. */}
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
          <CursorArrowRaysIcon className="h-4 w-4 shrink-0 text-plum" />
          Hover an ad to view it or copy it for your product
        </p>
        {searchAds.length > 0 && !searching && (
          <ResearchFilters sortBy={sortBy} onSortChange={handleSortChange} />
        )}
      </div>

      <div ref={scrollRef} className="@container flex-1 min-h-0 overflow-y-auto">
        {(
          <>
            {/* A re-search hides the ads it is about to replace: they belong to
                the phrase that was in the box before it, and leaving them under a
                spinner reads as results for the one just submitted. */}
            {(searching || ((loading || arriving) && searchAds.length === 0)) && <ResearchSkeleton />}
            {!loading && !arriving && !searching && searchAds.length === 0 && (
              <EmptyState
                icon={<MagnifyingGlassIcon className="w-10 h-10" />}
                /* A search that found nothing names the phrase back, so it reads
                   as a real answer rather than a broken box. Meta matches only
                   ads carrying every word, so the copy suggests fewer words. */
                title={searchTerm ? `No ads for “${searchTerm}”` : "Search Meta's Ad Library"}
                description={
                  searchTerm
                    ? "Meta matches ads carrying every word you typed, so fewer words usually find more."
                    : "Type what your competitors sell, or a brand name."
                }
              />
            )}
            {!searching && searchAds.length > 0 && (
              <>
                {visibleAds.length === 0 ? (
                  /* An empty filtered grid has nothing to scroll, so it cannot page
                     its way out. The copy names the loaded count and points at the
                     filter as the way out. */
                  <p className="text-sm text-slate text-center mt-8 px-6 leading-relaxed">
                    {`None of the ${searchAds.length} ads loaded are ${emptyFilterLabel}.`}
                    <br />
                    <span className="text-slate">Widen a filter to see what did load.</span>
                  </p>
                ) : (
                  /* Columns, not a grid, because ads run 1:1, 4:5, 9:16 and 16:9
                     and a grid row pads to its tallest cell.

                     break-inside-avoid is what stops a card being sliced in half
                     across a column boundary. */
                  <div className="columns-1 @min-[360px]:columns-2 @min-[520px]:columns-3 @min-[860px]:columns-4 gap-3">
                    {visibleAds.map((ad) => (
                      <div key={ad.id} className="mb-3 break-inside-avoid">
                        <CompetitorAdCard
                          ad={ad}
                          saved={savedIds.has(ad.id)}
                          saving={savingId === ad.id}
                          onSave={() => handleSave(ad)}
                          onUnsave={() => handleUnsaveByMetaId(ad.id)}
                          onOpen={() => setDetailAd(ad)}
                          onCopy={(rect) => handleCopyAd(ad, rect)}
                          onSearchBrand={handleSearchBrand}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* The sentinel sits inside the scroller, below the wall. The
                    observer's rootMargin is what loads the page early. */}
                <div ref={sentinelRef} aria-hidden className="h-px w-full" />

                {/* Auto-paging is silent by design — no spinner mid-scroll — but
                    "nothing more is coming" has to be said, or the reader keeps
                    waiting at a bottom that will not move. */}
                {loadingMore && (
                  <p className="py-3 text-center text-xs text-slate">Loading more…</p>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* The footer is a readout, not a control: how much is loaded and, once the
          provider runs out, that the bottom is the bottom. It sits outside the
          scroller so it is readable without reaching the end. */}
      {hasResults && (
        <div className="shrink-0 pt-3 mt-1 border-t border-slate/15">
          {/* Two numbers when a filter is on, because a single count over a
              narrowed grid reads as everything the search found. */}
          <p className="text-center text-xs text-slate">
            {countLine}
            {exhausted && (
              <span className="block mt-0.5">{`That's everything Meta has for “${searchTerm}”.`}</span>
            )}
          </p>
        </div>
      )}

      {/* A card click opens this modal to read the ad. Copying is its explicit
          "Copy this ad" button.

          ⚠️ The rect is read while the modal is still on screen, then the modal
          closes and the copy runs. */}
      <CompetitorAdModal
        ad={detailAd}
        isOpen={!!detailAd}
        onClose={closeDetail}
        saved={!!detailAd && savedIds.has(detailAd.id)}
        saving={!!detailAd && savingId === detailAd.id}
        onToggleSave={handleToggleSaveDetail}
        onCopy={(rect) => {
          const ad = detailAd;
          closeDetail();
          handleCopyAd(ad, rect);
        }}
      />

      <AdFlightOverlay flight={flight} onDone={clearFlight} />

      <Toast message={toast} isOpen={!!toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
