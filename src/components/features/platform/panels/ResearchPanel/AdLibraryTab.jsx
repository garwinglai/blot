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
// Moved up a level when Ad templates started flying too: two panels use it and
// nothing in it is research-specific.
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
 * ⚠️ IT IS THE ONLY THING LEFT BOUNDING WHAT THE SCROLL CAN SPEND, now that the
 * Load more button is gone and there is no page cap. Each page is a live
 * provider call — paging is the one request searchCache.js never serves — so the
 * rule is one page per scroll GESTURE, not one per intersection. Without it, a
 * sentinel that never leaves the viewport (a filter leaving three cards on
 * screen, an observer re-armed by a re-render) can page the whole library while
 * the reader does nothing at all.
 *
 * 24px is under any real scroll to a new bottom and over macOS rubber-banding,
 * so honest scrolling never notices it exists.
 */
const SCROLL_NUDGE_PX = 24;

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
 * ⚠️ IT SEARCHES BEFORE IT IS ASKED, FROM A BOX THAT OPENS PRE-FILLED. Every ad
 * on this tab used to arrive from chat, so a tab named "Ad Library" opened on a
 * grid with no way to search it; then a blank keyword box, which asked the owner
 * to guess what Meta would match; then an industry dropdown, which implied Meta
 * had industries and searched their multi-word names. It now opens holding one
 * word for what the owner sells and has already run it. The chat card still seeds
 * the same state, and everything downstream — the cache, the cursors, the
 * persisted set — is untouched. See lib/ads/research/industrySearch.js.
 *
 * ⚠️ IT IS A UTILITY, NOT THE PRODUCT. Everything on this tab is a view of a free
 * public tool the owner could open in another window. Meta publishes no spend,
 * impressions or click-through, so nothing here is ranked by performance and no
 * copy may imply it is. The paragraph that used to say so on screen was removed
 * at the owner's request — the constraint did not go with it. The deep read lives
 * on the other tab.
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
  // Whether a search is in flight. Separate from `loading` (restoring a
  // conversation's set) because a re-search has to hide ads that ARE loaded —
  // the old ones belong to the industry that was showing before it.
  const [searching, setSearching] = useState(false);
  /**
   * What is in the search box.
   *
   * ⚠️ IT IS NOT PART OF clearDisplay. Opening the panel is a fresh start for the
   * GRID — see the reset effect below — but a phrase the owner typed is a
   * standing choice, not stale results. Clearing it would bounce someone who is
   * studying an adjacent market back to their own on every reopen, and would
   * leave an empty box over ads it no longer describes.
   */
  const [query, setQuery] = useState("");
  /**
   * Which of the two questions the box is asking, and what is typed in the
   * business one.
   *
   * ⚠️ THE MODE IS NOT PART OF clearDisplay EITHER. Like the phrase, it is a
   * standing choice about what the owner is doing, not a property of the results
   * on screen — snapping back to keyword on every reopen would undo a decision
   * they made deliberately.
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
   * ⚠️ IT HOLDS THE AD, NOT AN ID. The grid re-sorts and re-filters under it and a
   * page can land mid-read, so resolving an id back to a row on every render is a
   * modal that can empty itself while someone is looking at it. The ad object is
   * already immutable for the session; keeping it is the whole fix.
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

  /**
   * ⚠️ NOTHING SCROLLS THE READER ANY MORE, AND THE DELETION IS THE POINT. A page
   * used to arrive on a click, so jumping to the first new ad was answering the
   * question that click asked. Pages now arrive because the reader is already
   * scrolling — moving them mid-gesture would be the panel wrestling them for the
   * scrollbar. The gridRef, the scrollToId state and the effect that resolved it
   * all went with the button.
   */

  // Per-conversation research, kept for the session so returning to a chat shows
  // its results — including everything pulled via "Find 10 more". The panel is a
  // persistent panel (mounted once), so this Map survives navigation. The DB
  // (/api/research/latest) is the cross-reload baseline.
  // Map<convId, { ads, searchTerm, pageId, country, cursors, searchMediaType }>.
  const cacheRef = useRef(new Map());

  /**
   * Every result set this session has already paid for, keyed by the search that
   * bought it. Map<researchCacheKey, { ads, searchTerm, pageId, country, cursors,
   * searchMediaType }>.
   *
   * ⚠️ IT IS WHAT MAKES BACK FREE. Every entry on the workspace trail is a search
   * the owner already ran, so without this, walking back through three searches
   * would buy all three again — a provider call each, 3 to 45 seconds each, for
   * results we held minutes ago. It pays for itself on ordinary use too: flipping
   * country US → CA → US costs two calls instead of three.
   *
   * ⚠️ SESSION-ONLY AND DELIBERATELY SO. The Ad Library moves slowly but it does
   * move, and a set cached across reloads would be a stale answer with a
   * confident grid around it. A refresh starts clean.
   *
   * ⚠️ IT IS NOT lib/ads/research/searchCache.js DOING THE SAME JOB TWICE. That
   * one is server-side, shared across every owner, and covers FIRST PAGES ONLY —
   * a cursor is a position in a live result set, so it can never serve a paged
   * one. This holds what is actually on THIS owner's screen, pages included, and
   * returns it with no round trip at all. Replaying a step off the trail needs
   * exactly that: stepping back to a wall the owner had scrolled forty ads down
   * has to come back forty ads down, and the server cache would hand back page
   * one of it.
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
      // ⚠️ WHICH QUESTION THESE ADS ANSWER, AND IT HAS TO TRAVEL WITH THEM. A set
      // pulled from one advertiser's library is paged by page id; a keyword set
      // is paged by its phrase. Load more with the wrong one appends a different
      // corpus mid-scroll, and the only visible symptom is a brand's wall filling
      // up with strangers.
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
   * ⚠️ THE VIEW IS PUBLISHED FROM THE HANDLERS, NOT FROM AN EFFECT WATCHING THE
   * STATE. An effect cannot tell a move from its own consequences: submitting a
   * keyword resets three view controls synchronously and then lands a search
   * five seconds later, which is two state changes for one action — and it would
   * have recorded two steps, the first of them a place the owner was never in.
   * A handler knows what was asked at the moment it is asked, so it records the
   * ASK. Everything else — the opening search, a conversation restoring, a
   * replay landing — LANDS instead, and a land is not a step.
   *
   * ⚠️ THE WHOLE BLOCK SITS THIS EARLY IN THE FILE ON PURPOSE. The conversation
   * effect below lands a view, and a useCallback named in an effect's dependency
   * array is read while the component renders, not when the effect runs — so
   * declaring these after their first use is a TDZ crash on the first paint, not
   * a lint warning.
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
   * ⚠️ IT IS THE ONE PLACE A REPLAY CAN LOOK LIKE A CHOICE. Everything else the
   * trail replays is set here, but country and status live on the shell (the
   * popover that owns them is in the panel header), so a replay has to hand them
   * up and wait — and the settle effect then sees exactly what it sees when the
   * owner picks a country by hand. Matching on the VALUES rather than on a timer
   * makes the two tellable apart deterministically: whatever comes back carrying
   * the pair the replay sent is that replay's echo, and an echo is not a step.
   */
  const pendingReplayFiltersRef = useRef(null);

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
        // ⚠️ WITHOUT THIS, A RESTORED ADVERTISER WALL PAGES BY ITS OWN NAME. The
        // set comes back looking right and the first "load more" quietly appends
        // whoever else mentions that brand — a wrong corpus with no error.
        page_id: pageId,
      }),
    }).catch(() => {});
  }, []);

  /**
   * ⚠️ EVERY OPEN LANDS ON AN EMPTY GRID. The tab is kept mounted with its display
   * toggled, so without this it comes back showing the last search's ads — stale
   * results under a control that has moved on since.
   *
   * ⚠️ WHICH IS WHAT ARMS THE AUTO-SEARCH, not just what tidies up. The effect
   * that runs the selected industry fires on an empty grid, so this is the thing
   * that makes reopening the panel re-run the search rather than show a frozen
   * one. The industry itself deliberately survives — see `industryId`.
   *
   * ⚠️ IT CLEARS THE DISPLAY, NOT THE DATA. Wiping the session cache and the
   * persisted set too would mean opening the panel silently destroyed research
   * the owner paid for. This decides only what is on screen; switching to another
   * chat and back still restores.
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
   *
   * ⚠️ AND NOT WHEN BACK OR FORWARD OPENED IT EITHER, for the same reason one
   * commit later. A step restores the grid in the replay effect below, then this
   * fires and would wipe it — see ResearchPanel, which decides `openWasReplay`
   * because only the parent can tell an arrival from a step taken inside a panel
   * that was already open.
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
            // `cursors` on newer rows; older rows only ever stored a single
            // `cursor`, which belonged to whatever media type they searched.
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
   * ⚠️ `|| cur` AND NOT A PLAIN ASSIGNMENT. The brand kit arrives from SWR, so
   * this effect can fire long after the owner has typed something of their own,
   * and a straight set would overwrite it mid-keystroke. It seeds an empty box
   * once and never speaks again.
   *
   * Null when the brand kit has no industry yet, or carries a label the term map
   * has never heard of. The box then opens empty and waits, which is the honest
   * answer: there is nothing to search on the owner's behalf.
   */
  const defaultTerm = defaultSearchTerm(business?.industry);
  useEffect(() => {
    if (defaultTerm) setQuery((cur) => cur || defaultTerm);
  }, [defaultTerm]);

  /**
   * Run a search — a keyword, or everything one advertiser is running.
   *
   * ⚠️ A pageId MAKES THE TERM A LABEL, NOT A QUERY. When it is set the provider
   * is asked for that page's library and the term is only what the grid and the
   * empty state call it — searching a brand's NAME instead would return whoever
   * ELSE mentions them, which is a different question and usually the wrong one.
   *
   * ⚠️ AND A pageId FORCES MEDIA "ALL". The advertiser endpoint has no media
   * filter, so narrowing there is a filter the provider ignores while the panel
   * claims the grid was narrowed. The format control still works — it sifts what
   * came back — but the CURSOR has to be filed under the type actually used, or
   * load more pages a result set that was never fetched.
   *
   * ⚠️ IT BANKS THE CURSOR UNDER THE MEDIA TYPE IT RAN UNDER, not always "ALL".
   * Load more reads cursors[media] and a cursor filed under the wrong key pages a
   * different result set — see the note on `cursors`.
   *
   * ⚠️ IT DOES NOT TOUCH THE VIEW CONTROLS, AND THAT MOVED HERE FROM THERE. They
   * used to reset on every search, back when the only search was a new keyword
   * and a "video only" chip left over from the last one silently hid most of the
   * new set. Status and country re-run the SAME search with one parameter
   * changed, so resetting there throws away a filter the owner set seconds ago
   * for no reason. Resetting is now the job of the two events that really do
   * change the subject: picking an industry, and clearDisplay.
   */
  const handleSearch = useCallback(async (term, opts = filtersRef.current, pageId = null) => {
    if (!term) return;
    const f = withDefaults(opts);
    const media = pageId ? "ALL" : f.mediaType;
    /**
     * ⚠️ THE OLDER SEARCH IS ABORTED, NOT LEFT TO RACE. Filters can start one
     * while another is in flight, and today's provider takes anywhere from 3 to
     * 45 seconds — so without this the SLOWER response wins and the grid ends up
     * showing the filter set the owner moved away from.
     */
    searchAbortRef.current?.abort();

    /**
     * ⚠️ THE CACHE IS CHECKED BEFORE A SPINNER IS EVEN SHOWN, and that is the
     * point of putting it here rather than at the call sites. Back, forward, a
     * country flipped and flipped again, and a chat card re-opening the same
     * search all land in this one function — a hit returns the set on the same
     * frame, with no flash of skeleton over ads we already have.
     */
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
      /**
       * ⚠️ THE CURSOR IS FILED UNDER THE MEDIA TYPE THE SEARCH RAN UNDER, not
       * always "ALL". A cursor belongs to the WHOLE param set, so a page taken
       * under a video-only search is not a position in the unfiltered results —
       * paging it from the wrong key returns a different corpus mid-scroll.
       */
      const nextCursors = { [media]: data.cursor || null };
      // The term is kept even when nothing came back, so the empty state can name
      // what was searched instead of inviting a search that just happened.
      const set = {
        ads, searchTerm: term, pageId, country: f.country, cursors: nextCursors, searchMediaType: media,
      };
      setResearch(set);
      // ⚠️ AN EMPTY RESULT IS CACHED TOO. "Meta has nothing for this phrase" is an
      // answer, and buying it a second time to be told the same thing is the one
      // case where re-searching is guaranteed to be wasted money.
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
    // ⚠️ A BEAT BEFORE FIRING, BECAUSE EVERY CLICK IN THAT POPOVER COSTS A SEARCH.
    // Country is ten options in a row: walking US → CA → GB to find the right one
    // is three provider calls without this, and the first two are already stale
    // by the time they land.
    const t = setTimeout(() => handleSearch(searchTermRef.current, filters), FILTER_SETTLE_MS);
    return () => clearTimeout(t);
  }, [filters, handleSearch, recordSearchView]);

  /**
   * A submitted phrase is a new subject.
   *
   * ⚠️ IT RESETS THE VIEW CONTROLS, because they describe the OLD result set. A
   * "carousel only" filter left on from real estate hides almost all of pet
   * supplies, and the sort is an order over ads that are gone. Status and country
   * deliberately do NOT do this — see handleSearch.
   */
  const handleSubmitQuery = useCallback((term) => {
    setFormat("all");
    setMaxDays("any");
    setSortBy("relevance");
    // ⚠️ RECORDED FROM THE ASK, BEFORE THE SEARCH RUNS AND WHETHER OR NOT IT
    // FINDS ANYTHING. A search that comes back empty is still somewhere the
    // owner went, and replaying it has to reproduce the empty grid — recording
    // on success instead would quietly drop exactly the steps someone is most
    // likely to want to walk back out of.
    recordSearchView({
      mode: "keyword", term, pageId: "", format: "all", maxDays: "any", sortBy: "relevance",
    });
    handleSearch(term);
  }, [handleSearch, recordSearchView]);

  /**
   * "Copy this ad" sends it to the composer, with the ask already written.
   *
   * ⚠️ IT IS BEHIND A NAMED BUTTON NOW, NOT THE CARD'S CLICK. This rewrites the
   * composer, attaches a reference and opens the product picker — a whole turn's
   * worth of intent — and firing it from a bare click on the wall meant the only
   * way to READ an ad was to commit to remaking it. Two buttons reach it: "Copy
   * ad" on the card's hover, and "Copy this ad" in CompetitorAdModal. Both hand
   * over a rect so the flight starts from the picture that was clicked. The drag
   * path is unchanged, because dragging into the composer already IS the act.
   *
   * ⚠️ IT HANDS OVER A URL TO FETCH, NOT AN IMAGE — the same payload the drag
   * path builds, so both routes land in one place (useChatInputDrop). Meta's
   * creative urls are signed and expire, so the composer re-hosts the bytes
   * before they are worth anything to an image model.
   *
   * ⚠️ AN AD WITH NO STILL HAS NOTHING TO COPY. Some carry only a video whose
   * poster frame never resolved; sending one would prefill an ask about an image
   * that is not there. The card is still readable and still opens on Meta.
   */
  const handleCopyAd = useCallback((ad, rect) => {
    /**
     * ⚠️ THE LOCK IS CHECKED BEFORE ANYTHING ELSE, INCLUDING THE FLIGHT. The
     * walkthrough opens this very panel while the composer is shut, so without
     * this the ad flew to a box that would silently refuse it. Said in the toast
     * rather than in `actionError`: nothing is wrong with the ad, and the header
     * error line is where "that ad has no still" belongs.
     */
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
     * ⚠️ THE FLIGHT IS COSMETIC AND MUST STAY THAT WAY. It says where the ad went
     * — the panel is on the right (or the modal centre-screen), the composer
     * bottom-left, and a thumbnail appearing silently down there was a state
     * change with no event attached. It is started BEFORE the attach and depends
     * on nothing it returns, so a missing rect or a reader who has asked for less
     * motion simply gets the result without the picture of it.
     *
     * ⚠️ THE RECT IS MEASURED BY THE CALLER, ON THE CLICK. From the card that is
     * a live masonry over lazily decoding images; from the modal it is an element
     * the same handler is about to dismiss. Either way, a rect read one tick
     * later belongs somewhere else or nowhere.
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
   * ⚠️ BY PAGE ID, NEVER BY NAME. Searching "Rhykin Pet Co" as a keyword returns
   * ads whose TEXT contains those words — their own, plus whoever else mentions
   * them — and only the handful that happened to match. Their actual library held
   * 833 against a keyword search's 3 (measured). The page id is already on every
   * ad the panel is showing, so a card click needs no lookup at all; the business
   * box has to resolve one because a typed name is not yet an advertiser.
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

  /**
   * ⚠️ SWITCHING MODE DOES NOT SEARCH, AND THAT IS THE DIFFERENCE BETWEEN THE TWO
   * BOXES. A keyword mode still holds a phrase that could be re-run, but the
   * business box holds a NAME that has not been resolved to a page yet — running
   * on the switch would either search a brand's name as a keyword (the wrong
   * question) or search nothing at all.
   */
  const handleModeChange = useCallback((next) => setSearchMode(next), []);

  /**
   * Status is the one control in the toolbar that spends money.
   *
   * ⚠️ IT WRITES TO THE SHELL'S FILTERS RATHER THAN RUNNING A SEARCH ITSELF, so
   * the settle-and-re-run effect above handles it like every other provider
   * parameter. Calling handleSearch here directly would fire immediately AND
   * again 450ms later when `filters` changed — two paid searches for one click.
   */
  const handleStatusChange = useCallback((status) => {
    onFiltersChange?.({ ...withDefaults(filtersRef.current), status });
  }, [onFiltersChange]);

  /**
   * The three free controls, wrapped so each one is a step.
   *
   * ⚠️ THEY COST NOTHING AND THEY ARE STILL MOVES. Format, running time and sort
   * never touch the network — they sift and reorder ads already paid for — but
   * they change what is on the screen, which is the only test that matters for a
   * back button. They are also the likeliest thing an owner wants to undo:
   * narrowing to carousels, seeing four ads, and wanting the wall back is one
   * click if these are steps and a re-derivation from memory if they are not.
   *
   * Replaying one is free, so nothing here needs guarding against cost.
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
   * ⚠️ IT REPLAYS THE ASK AND LETS handleSearch ANSWER IT, rather than restoring
   * a snapshot of ads. Every place on the trail is a search this session already
   * ran, so the result cache holds it and the grid comes back on the same frame
   * — with the difference that if the cache HAS been evicted, the owner gets the
   * real current answer instead of a set that looks live and is an hour old.
   *
   * ⚠️ COUNTRY AND STATUS GO UP, NOT ACROSS. They belong to the shell, so this
   * hands them to onFiltersChange and lets the settle effect run the search —
   * writing them here as well would fire two searches for one step. Announced
   * through pendingReplayFiltersRef first so that effect knows the change coming
   * back down is this replay's echo and not the owner picking a country.
   *
   * ⚠️ AND IT IGNORES A REPLAY MEANT FOR ANOTHER PANEL. viewReplay is the
   * workspace's single channel; every panel hears every step.
   */
  const replaySeqRef = useRef(viewReplay?.seq ?? 0);
  useEffect(() => {
    const seq = viewReplay?.seq ?? 0;
    if (seq === replaySeqRef.current) return;
    replaySeqRef.current = seq;
    if (viewReplay.panel !== "research") return;

    const v = viewReplay.view;
    if (!v) {
      // A place from before anything was searched here. Put the grid back to
      // empty rather than leaving the last search sitting under a stack that
      // has moved past it.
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
   * ⚠️ ONLY WHEN THERE IS NOTHING ALREADY ON SCREEN, and each of the three ways
   * something can be is checked separately. A chat card's payload arrives in the
   * SAME commit as the open, so `searchAds` is still stale-empty here — hence the
   * panelData check, without which "View competitor ads" would race its own card
   * and could overwrite it. A restored conversation arrives a fetch later, hence
   * the `loading` check. And a search that legitimately found nothing sets
   * searchTerm with no ads, hence checking that too rather than just the count.
   *
   * ⚠️ THE ATTEMPT IS MARKED, NOT THE SUCCESS. A failed search leaves the grid
   * empty and searchTerm null — exactly the state this effect fires on — so
   * marking on success would retry forever, once per render, spending a provider
   * call each time. The owner presses Search to try again.
   *
   * ⚠️ KEYED ON THE CONVERSATION AS WELL AS THE OPEN, because switching chats
   * empties the grid without reopening the panel. One search per open per chat.
   *
   * ⚠️ IT READS THE BOX THROUGH A REF. Depending on `query` would fire a paid
   * search on the way to a typed phrase — "s", "sa", "saa" — since every one of
   * those leaves the grid empty and the box non-empty, which is exactly the state
   * this effect wants.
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
    /**
     * ⚠️ LANDED, NOT RECORDED — THE OWNER DID NOT DO THIS. The tab searches
     * itself on arrival, so recording it would put a step on the stack for
     * merely opening the panel, and Back would offer to return the owner to the
     * search they are already looking at. Landing tells the trail where they are
     * so their FIRST real search has somewhere to come back to.
     */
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
        setToast("Saved to My creatives");
        // ⚠️ The row was written server-side, so the Assets panel's own SWR cache
        // knows nothing about it — without this, opening Assets showed a stale list
        // until a manual refresh. Same key the assets hook uses.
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
      // confirmation and the same cache refresh as saving — otherwise the Assets
      // panel keeps showing an ad the owner just removed.
      setToast("Removed from My creatives");
      revalidateAssets();
    } catch (err) {
      console.error("[AdLibraryTab] unsave failed:", err.message);
      setActionError(err.message || "Couldn't remove that ad. Try again.");
    } finally {
      setSavingId(null);
    }
  };

  // Load more pages the ACTIVE format, so asking for more video gets more video
  // rather than another mixed page you'd have to filter again. This is the only
  // control in the panel that spends a paid search, hence the explicit label.
  //
  // "All" pages whatever the original search covered — if Blot searched video,
  // "all" here still means that video search, not a fresh unfiltered one.
  //
  // ⚠️ CAROUSEL PAGES THE UNFILTERED SEARCH, because Meta has no carousel bucket
  // (see formatToApiMedia). It is the one format we can recognise and cannot ask
  // for, so the button below deliberately does not promise it.
  //
  // ⚠️ AND AN ADVERTISER WALL ALWAYS PAGES UNFILTERED, because the advertiser
  // endpoint takes no media type at all. Sending one would be a filter the
  // provider ignores while the cursor is filed under a key nothing fetched.
  const loadMoreApiMedia = searchPageId
    ? "ALL"
    : format === "all" ? searchMediaType : formatToApiMedia(format);

  const handleLoadMore = async () => {
    if ((!searchTerm && !searchPageId) || loadingMore) return;
    setLoadingMore(true);
    setActionError(null);
    try {
      // ⚠️ PAGE THE SAME SUBJECT THE GRID CAME FROM. An advertiser wall continued
      // by its NAME appends whoever else mentions that brand — a different corpus
      // arriving mid-scroll, with nothing on screen to say so.
      const qs = new URLSearchParams(
        searchPageId ? { pageId: searchPageId, country } : { query: searchTerm, country },
      );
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

      /**
       * ⚠️ NO CURSOR IS THE ONLY PROOF THERE IS NOTHING LEFT, AND AN EMPTY PAGE
       * IS NOT. A page can come back entirely duplicate — one advertiser running
       * the same creative across a page boundary — while more pages exist behind
       * it, so treating "nothing new" as the end stops paging a search that had
       * plenty more. The old copy declared the search over on any empty page and
       * sent the owner off to pick a different keyword, which was that mistake
       * said out loud.
       */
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
      // ⚠️ THE PAGED SET REPLACES WHAT THE CACHE HELD FOR THIS SEARCH. Without
      // this, stepping away and back would serve the FIRST page of a wall the
      // owner had scrolled forty ads down — the cache quietly undoing the paging
      // it was added to protect. The key is the search's, not the page's; the
      // status has to come from the same place the request did.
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
   * ⚠️ NAME BOTH FILTERS, NOT THE FIRST ONE THAT IS SET. "No carousels" under a
   * grid that is also capped at 30 days blames the wrong control, and the owner
   * widens the one that was not the problem.
   */
  const formatWord = { image: "images", video: "video ads", carousel: "carousels" }[format] || "ads";
  const emptyFilterLabel = maxDays === "any"
    ? formatWord
    : `${formatWord} running under ${maxDays} days`;

  /**
   * How much is on screen, and how much was paid for.
   *
   * ⚠️ TWO NUMBERS WHENEVER A FILTER IS ON, because "21 ads" over a grid the
   * owner narrowed reads as everything the search found — and the next thing
   * they do is buy another page looking for ads they already have. A page is
   * neither a fixed size nor 50: Meta returns ~30 and rankCompetitorAds collapses
   * repeated creatives, so a page lands at roughly 17-25 cards and the only
   * honest way to say how many are loaded is to count them.
   */
  const hasResults = !!searchTerm && searchAds.length > 0;
  const countLine = visibleAds.length === searchAds.length
    ? `${searchAds.length} ${searchAds.length === 1 ? "ad" : "ads"} loaded`
    : `Showing ${visibleAds.length} of ${searchAds.length} loaded`;

  /**
   * Buy the next page a little before the reader reaches the bottom. This is the
   * ONLY way to page now — the Load more button is gone, because a button beside
   * a wall that already loads itself is a control with nothing left to do.
   *
   * ⚠️ EVERY GUARD IN HERE IS A GUARD ON SPENDING, and with the button went the
   * page cap it used to hand off to. The scroll nudge replaces it: the reader has
   * to have MOVED since the last auto-page, so a sentinel that never leaves the
   * viewport — a filter leaving three cards on screen, an observer re-armed by a
   * re-render — buys one page and then waits for a human. Honest scrolling pages
   * forever, because a reader going down a wall always moves more than 24px.
   *
   * ⚠️ READ THROUGH REFS, NOT DEPS. handleLoadMore is rebuilt every render, so
   * depending on it would tear down and rebuild the observer constantly — and an
   * observer rebuilt mid-scroll re-fires on an element already in view, which is
   * a second page bought for the same scroll.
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
    /**
     * ⚠️ `searching` IS A DEPENDENCY BECAUSE THE SENTINEL UNMOUNTS WITH THE WALL.
     * A re-search (status, country) hides the grid while it runs and mounts a
     * fresh sentinel when it lands — and an observer still holding the DETACHED
     * one never fires again. Nothing breaks visibly: preloading just silently
     * stops working after the first filter change, which is the kind of thing
     * that gets found months later.
     */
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
   * ⚠️ WITHOUT THIS THE PANEL OPENS ON "PICK AN INDUSTRY" AND THEN SEARCHES. The
   * industry comes from the brand kit over SWR, so between the first paint and
   * its answer the grid is empty with a search already on its way — and telling
   * the owner to do the thing that is happening is worse than a spinner. Same
   * lesson as `loading`'s initial value: effects run after the paint, so the
   * wrong screen gets a frame unless something holds it.
   *
   * A brand with no industry at all resolves to false here, and the empty state
   * is then the right answer — nobody is about to search anything.
   */
  const arriving = brandLoading && !searchTerm;

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden">
      {/* ⚠️ THE PICKER REPLACED A KEYWORD BOX, WHICH REPLACED A STRIP THAT
          REPEATED THE KEYWORD BACK AT YOU. Each step removed a thing the owner
          had to do before seeing an ad; this one removes the last of them.

          The panel's own heading moved up to the shell when this became a tab —
          a title repeated under a tab bar that already names the surface is one
          label too many.

          The saved-ads grid used to live behind a "Saved" toggle here. Saving now
          writes the ad into the asset library, so the Assets panel IS the saved
          view — a second place to look at the same ads was one surface too many,
          and it was the surface where they were NOT taggable. */}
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

      {/* ⚠️ THE ONE LINE THAT SURVIVED, AND IT IS AN INSTRUCTION RATHER THAN A
          CAVEAT. Three paragraphs used to sit here — the industry-to-keyword
          explainer, a drag-into-chat tip, and a note that Meta publishes no spend
          — and all three were preamble above the thing the tab exists for. This
          one earns its line because a wall of images gives no clue that the
          images are buttons: clicking one is the panel's whole point and is
          otherwise undiscoverable. */}
      {/* ⚠️ THE SORT SITS HERE RATHER THAN OVER THE GRID, and the pairing is the
          point: this row is "what you are looking at and how it is ordered". A
          lone dropdown floating above the wall read as a third row of chrome.
          Only once there is something to order — a sort over nothing is a dead
          control, and the sentence still needs its line either way. */}
      <div className="mb-3 flex items-center justify-between gap-2 px-1">
        {/* ⚠️ IT IS THE ONLY THING THAT SAYS THE IMAGES ARE BUTTONS, so it is
            drawn as an instruction rather than a caption. At 11px slate it sat
            below the threshold anyone reads on a wall of full-colour creative —
            the copy was already right and simply invisible. Ink weight and the
            cursor glyph carry it now. */}
        {/* ⚠️ IT NAMES BOTH ACTIONS, BECAUSE THERE ARE TWO NOW. It read "Click an
            ad to copy for your product" while the click did the copying; the
            hover now offers View and Copy ad, and a line still promising that a
            click copies would be the wall making a promise it no longer keeps.
            The word "hover" is what makes the buttons findable at all — they are
            invisible until the pointer is over a card. */}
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
                /* ⚠️ A SEARCH THAT FOUND NOTHING IS NOT AN EMPTY TAB. Inviting a
                   search that just ran, and failed, reads as the box being
                   broken. Naming the phrase back says it worked and the Ad
                   Library holds nothing for it — and names the thing to change,
                   since Meta matches only ads carrying EVERY word, so a long
                   phrase is a narrow search. */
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
                  /* ⚠️ IT CANNOT SAY "SCROLL FOR MORE", WHICH IS THE ONLY THING
                     LEFT THAT PAGES. An empty grid has nothing to scroll, so the
                     wall cannot grow its way out of this — the filter is the only
                     way out and the copy has to say so. Naming the count is what
                     makes that obvious: 48 loaded and 0 matching is a fact about
                     the filter, while "nothing matches" reads as a dead search. */
                  <p className="text-sm text-slate text-center mt-8 px-6 leading-relaxed">
                    {`None of the ${searchAds.length} ads loaded are ${emptyFilterLabel}.`}
                    <br />
                    <span className="text-slate">Widen a filter to see what did load.</span>
                  </p>
                ) : (
                  /* ⚠️ COLUMNS, NOT A GRID, BECAUSE THE CARDS ARE NO LONGER ONE
                     SHAPE. Ads run 1:1, 4:5, 9:16 and 16:9, and a grid row is as
                     tall as its tallest cell — so a single story-format ad in a
                     row of squares padded the other three with dead space. Cards
                     flow down each column instead and pack against whatever is
                     above them, which is what makes the wall look scattered.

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

                {/* ⚠️ THE SENTINEL SITS INSIDE THE SCROLLER, BELOW THE WALL, AND
                    ITS HEIGHT IS THE PRELOAD. A zero-height element at the very
                    bottom is only "reached" once the reader is already staring at
                    empty space; the observer's rootMargin is what buys the page
                    before that, and this is just the thing it watches. */}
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

      {/* ⚠️ THE FOOTER IS A READOUT NOW, NOT A CONTROL. Load more went when the
          wall started loading itself: a button whose only job was the thing
          scrolling already does is a control asking to be clicked for nothing.
          What is left is the part the button could not answer — how much is here
          — and, once the provider runs out, the fact that the bottom is the
          bottom. Both belong outside the scroller so they are readable without
          reaching the end of a wall that keeps growing. */}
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

      {/* ⚠️ THE CARD'S CLICK LANDS HERE, AND COPYING IS THE BUTTON INSIDE IT. A
          click on the wall used to fire the copy flow directly, which made the
          only way to READ an ad a commitment to remaking it — the headline, the
          primary text, the CTA and the video were all on Meta, one tab away, on
          the panel whose whole job is judging creative. The modal is where those
          live; "Copy this ad" in its footer is the deliberate second click.

          ⚠️ THE MODAL CLOSES BEFORE THE COPY RUNS, and the order matters: the
          flight starts from the creative's rect, so the rect is read here — while
          the modal is still on screen — and handed straight to handleCopyAd. */}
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
