"use client";

import { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { deriveChatScope } from "@/lib/workspace/panelScope";
import {
  EMPTY_TRAIL, visit, land, stepBack, stepForward, clearTrail, peekBack, peekForward,
} from "@/lib/workspace/panelTrail";

const WorkspaceContext = createContext(null);

// "docs" is deliberately absent — Guides is switched off for now. The panel and
// its guides still exist on disk; dropping the id here is the single gate that
// blocks every way in (deep link ?panel=docs, GuideLink, DocsPanel's own nav),
// because applyPanel and the URL-restore effect both check this list. Put "docs"
// back to turn Guides on again.
const VALID_PANELS = ["campaigns", "research", "products", "assets", "brandkit", "landing", "settings", "plan"];

// The sidebar panels stay mounted once opened — hiding them via display:none
// instead of unmounting keeps scroll, filters, SWR cache, and DOM state warm so
// re-opening is instant. Other panels (chat-card / deep-link openers) mount and
// unmount as before.
const PERSISTENT_PANELS = new Set(["campaigns", "research", "products", "assets", "brandkit", "landing"]);

/**
 * "plan" is an ALIAS for the Campaigns panel's draft view, not a panel.
 *
 * The Plans panel merged into Campaigns, but "plan" is the id in every deep
 * link the app has ever emitted (`?panel=plan&cid=…`), in the chat's View Draft
 * pill, and in a dozen chat cards. Rewriting it here means every one of those
 * keeps landing on the right screen — and means there is exactly one place that
 * knows the two used to be separate.
 *
 * ⚠️ IT STAYS IN VALID_PANELS. That list is what the URL restore checks, so
 * dropping the id would make old links open nothing at all.
 */
function resolvePanel(panel, data) {
  if (panel !== "plan") return { panel, data };
  const next = { ...(data || {}) };
  // A bare open ("show me my drafts") lands on the Drafts tab; an open with an
  // id opens that draft.
  if (next.campaignId) next.draftView = true;
  else next.listTab = "drafts";
  return { panel: "campaigns", data: next };
}

export function WorkspaceProvider({ children }) {
  const [activePanel, setActivePanel] = useState(null);
  // Per-panel data. A hidden persistent panel must keep its own data (e.g. the
  // campaignId being viewed) so switching to another panel and back doesn't
  // wipe its sub-view.
  const [panelDataByPanel, setPanelDataByPanel] = useState({});
  // The Canvas image editor is a modal, not a sidebar panel — opened on demand
  // from the Assets "Edit" action and from a chat creative's "Edit" button.
  // Shape: { imageUrl, assetId?, chatEdit? } | null. A chatEdit pointer
  // ({ messageId, entryId }) means the edited image is committed back onto that
  // chat card; without it the modal edits a library asset session.
  const [canvasModal, setCanvasModal] = useState(null);
  // Monotonic counter incremented on every openPanel call WHERE THE CALLER
  // PASSED EXPLICIT DATA. Consumers (e.g. ProductManagementPanel re-applying
  // a searchQuery prefill) key effects off this so repeat clicks on the same
  // row with the same panelData reference still re-trigger the prefill —
  // object identity alone can't distinguish "user clicked the same row again"
  // from "no change". Sidebar-style openPanel("products") calls (no data
  // arg) do NOT bump this, preserving any local panel state the user has.
  const [openTick, setOpenTick] = useState(0);
  // Persistent panels that have been opened at least once this session. Used
  // by ContextPanel to know which panels to keep mounted in the DOM.
  const [openedPanels, setOpenedPanels] = useState([]);
  // chatScope is the sticky chat context — what Blot is "looking at" in chat.
  // Decoupled from activePanel so the user can dismiss the panel to reclaim
  // screen space while keeping the chat focused on the same campaign/product.
  // Shape: { panel: "campaigns", campaignId } | { panel: "products" } | null
  const [chatScope, setChatScope] = useState(null);
  // Open by default: the rail's job is to show where you can go, and a
  // collapsed menu hid half the destinations behind a chevron that named
  // nothing. The toggle stays for anyone who wants the shorter rail.
  const [isMenuExpanded, setIsMenuExpanded] = useState(true);
  // The chat's active conversation id, mirrored from useConversations.currentId
  // (the chat panel pushes it here). This is the RELIABLE identity for panels
  // that need to know which conversation is open — unlike useParams(), it
  // updates on new chat and on switches that use history.replaceState (which
  // does not re-fire Next's route params). null = a fresh, unsaved chat.
  const [activeConversationId, setActiveConversationId] = useState(null);
  // Panel→chat bridge: a panel (e.g. the Plan list) asks the chat to switch to
  // a specific conversation. useChatOrchestration consumes this {seq, id}
  // signal — seq bumps so re-requesting the same conversation still fires.
  const [openConvRequest, setOpenConvRequest] = useState(null);
  // Back/forward trail — { back, forward, current }, browser semantics. All the
  // transition rules live in lib/workspace/panelTrail so they're testable on
  // their own; this holds the state and pairs each step with the panel it opens.
  const [trail, setTrail] = useState(EMPTY_TRAIL);
  const searchParams = useSearchParams();

  // Ref mirror so callbacks can read latest panelDataByPanel without being
  // re-created on every change (which would invalidate downstream useCallback
  // deps for the 30+ consumers).
  const panelDataByPanelRef = useRef(panelDataByPanel);
  useEffect(() => { panelDataByPanelRef.current = panelDataByPanel; });

  // Derived: every consumer reads `panelData` for the active panel.
  const panelData = panelDataByPanel[activePanel] ?? {};

  /**
   * The query string syncUrl last wrote.
   *
   * ⚠️ THE APP ROUTER ROUTES history.replaceState BACK THROUGH useSearchParams,
   * so every panel open re-enters the restore effect below carrying the URL it
   * just wrote — and that effect rebuilds panelData FROM THE URL. Every key the
   * URL was never asked to hold is deleted a tick after it is set: the
   * generating page's `building` (the page opened and then fell back to the
   * list), the create flow's method, a campaign's name on the chip.
   *
   * Skipping our own echo is the whole fix. A real URL change — a deep link,
   * browser Back, another surface's own replaceState (the campaign page's tab,
   * the plan's ad/adset) — differs from what we wrote and restores as before.
   */
  const lastSyncedSearchRef = useRef(null);

  // Sync panel state from URL (on mount and when searchParams change via router.push)
  useEffect(() => {
    const currentSearch = searchParams.toString();
    if (lastSyncedSearchRef.current !== null && currentSearch === lastSyncedSearchRef.current) return;
    const rawPanel = searchParams.get("panel");
    if (rawPanel && VALID_PANELS.includes(rawPanel)) {
      const cid = searchParams.get("cid");
      const pid = searchParams.get("pid");
      const tab = searchParams.get("tab");
      const section = searchParams.get("section");
      const listTab = searchParams.get("list");
      const restored = {};
      if (cid) restored.campaignId = cid;
      else if (pid) restored.planId = pid;
      if (tab) restored.tab = tab;
      if (section) restored.section = section;
      if (listTab) restored.listTab = listTab;
      if (searchParams.get("draft") === "1") restored.draftView = true;
      // Which landing-page analysis is open. Its own param rather than reusing cid: a shared link
      // to a page read has to reopen THAT read, and the campaign params carry campaign meaning.
      const aid = searchParams.get("aid");
      if (aid) restored.auditId = aid;
      // An old ?panel=plan link resolves to the Campaigns panel's draft view,
      // exactly as a click would — see resolvePanel.
      const { panel, data: next } = resolvePanel(rawPanel, restored);
      setActivePanel(panel);
      setPanelDataByPanel((prev) => ({ ...prev, [panel]: next }));
      // A URL restore is where the session STARTS, not a step within it — record it
      // as the current place so the first real navigation has something to go back
      // to, but never push it onto the back stack.
      setTrail((t) => land(t, { panel, data: next }));
      // Reconcile the chat scope to the panel being restored (name backfills from the detail page).
      setChatScope(deriveChatScope(panel, next));
      if (PERSISTENT_PANELS.has(panel)) {
        setOpenedPanels((prev) => (prev.includes(panel) ? prev : [...prev, panel]));
      }
      // The state now reflects this URL, so a later echo of it is ours to ignore.
      lastSyncedSearchRef.current = currentSearch;
    }
  }, [searchParams]);

  const syncUrl = useCallback((panel, data) => {
    const url = new URL(window.location.href);
    if (panel) {
      url.searchParams.set("panel", panel);
      if (data?.campaignId) url.searchParams.set("cid", data.campaignId);
      else url.searchParams.delete("cid");
      if (data?.planId) url.searchParams.set("pid", data.planId);
      else url.searchParams.delete("pid");
      // Optional deep-link to a tab inside the campaign details page. When
      // unset, leave any existing tab param alone so CampaignDetailContent's
      // own URL sync can manage it.
      if (data?.tab) url.searchParams.set("tab", data.tab);
      if (data?.section) url.searchParams.set("section", data.section);
      else url.searchParams.delete("section");
      // Which Campaigns tab (On Meta / Drafts), and whether the open id is a
      // draft rather than a live Meta campaign. Both have to survive a refresh
      // or the user lands on a different screen than the one they linked.
      if (data?.listTab) url.searchParams.set("list", data.listTab);
      else url.searchParams.delete("list");
      if (data?.draftView) url.searchParams.set("draft", "1");
      else url.searchParams.delete("draft");
      if (data?.auditId) url.searchParams.set("aid", data.auditId);
      else url.searchParams.delete("aid");
    } else {
      url.searchParams.delete("panel");
      url.searchParams.delete("cid");
      url.searchParams.delete("tab");
      url.searchParams.delete("section");
      url.searchParams.delete("view");
      url.searchParams.delete("list");
      url.searchParams.delete("draft");
      url.searchParams.delete("aid");
    }
    // Written before the history call so the echo it triggers is already known.
    lastSyncedSearchRef.current = url.searchParams.toString();
    window.history.replaceState(null, "", url.toString());
  }, []);

  // The one place a panel actually becomes active. `record: false` is the back
  // button's escape hatch — replaying a popped entry must not push the view it
  // just left, or Back would bounce between two places forever.
  const applyPanel = useCallback((rawPanel, rawData, { record = true } = {}) => {
    if (!VALID_PANELS.includes(rawPanel)) return;
    // "plan" resolves to the Campaigns panel's draft view — see resolvePanel.
    // Done BEFORE anything reads panel/data so the trail, the URL, and the chat
    // scope all record the panel the user actually ends up on.
    const { panel, data } =
      rawData === undefined && rawPanel === "plan"
        // A bare openPanel("plan") is the old "show me my plans" — send it to
        // the Drafts tab rather than restoring whatever draft was last open.
        ? resolvePanel(rawPanel, {})
        : resolvePanel(rawPanel, rawData);
    // Preserve the panel's existing data when caller omits the data arg — this
    // is how the sidebar / chat-card "switch back" returns the user to their
    // last sub-view. Callers that mean "reset this panel" must pass {}.
    const nextData = data === undefined
      ? (panelDataByPanelRef.current[panel] ?? {})
      : (data ?? {});
    // `record: false` is the back/forward escape hatch — a replay must not push
    // the view it just left, or a step would bounce between two places forever.
    const entry = { panel, data: nextData };
    setTrail((t) => (record ? visit(t, entry) : land(t, entry)));
    setActivePanel(panel);
    setPanelDataByPanel((prev) => ({ ...prev, [panel]: nextData }));
    if (data !== undefined) setOpenTick((t) => t + 1);
    if (PERSISTENT_PANELS.has(panel)) {
      setOpenedPanels((prev) => (prev.includes(panel) ? prev : [...prev, panel]));
    }
    syncUrl(panel, nextData);
    // Reconcile the chat scope to the panel just opened — set it for scoped panels (campaign detail,
    // products, brand kit, plan), CLEAR it for scope-less ones. This is what stops a stale chip (e.g.
    // "Products") from lingering after the user navigates to a different panel.
    setChatScope(deriveChatScope(panel, nextData));
  }, [syncUrl]);

  const openPanel = useCallback((panel, data) => {
    applyPanel(panel, data);
  }, [applyPanel]);

  // Step one place along the trail. Replays that entry's data explicitly so the
  // user lands on the exact sub-view they were on, not that panel's latest state.
  // The trail transition and the panel open are separate: stepBack/stepForward
  // own the stacks, applyPanel({record:false}) just opens what they hand back.
  const step = useCallback((take) => {
    const moved = take(trail);
    if (!moved) return;
    setTrail(moved.trail);
    applyPanel(moved.entry.panel, moved.entry.data, { record: false });
  }, [trail, applyPanel]);

  const goBack = useCallback(() => step(stepBack), [step]);
  const goForward = useCallback(() => step(stepForward), [step]);

  // Closing ends the trail — stacks AND current place. Clearing `current` is what
  // keeps the next open clean: leave it set and that first open would stack the
  // pre-close place, so Prev would be back immediately.
  const resetPanelTrail = useCallback(() => {
    setTrail((t) => (t === EMPTY_TRAIL ? t : clearTrail()));
  }, []);

  const closePanel = useCallback(() => {
    setActivePanel(null);
    // Keep panelDataByPanel + openedPanels — persistent panels stay warm. (The
    // Plans panel still reopens to its list; that reset lives in openPanel so it
    // covers every open path, not just close→reopen.)
    setChatScope(null);
    resetPanelTrail();
    syncUrl(null, {});
  }, [syncUrl, resetPanelTrail]);

  // Open the Canvas image editor as a modal. Source shape:
  //   { imageUrl, assetId }                       — edit a library asset
  //   { imageUrl, chatEdit: { messageId, entryId } } — edit a chat creative,
  //     committed back onto that card on save.
  // The modal floats over everything; it never claims panel width or the URL.
  const openCanvasModal = useCallback((data) => {
    if (!data?.imageUrl) return;
    setCanvasModal(data);
  }, []);
  const closeCanvasModal = useCallback(() => setCanvasModal(null), []);

  const clearChatScope = useCallback(() => {
    setChatScope(null);
    setActivePanel((prev) => {
      if (prev === "campaigns" || prev === "products") {
        // Dismissing the chat scope chip is an explicit "drop this context"
        // signal — clear the panel's sub-view too so reopening shows the root.
        // This closes the panel, so the trail goes with it, same as closePanel.
        setPanelDataByPanel((data) => ({ ...data, [prev]: {} }));
        resetPanelTrail();
        syncUrl(null, {});
        return null;
      }
      return prev;
    });
  }, [syncUrl, resetPanelTrail]);

  // Checklist prefill bridge — set from GettingStartedChecklist, consumed by PersistentChatPanel
  const [checklistPrefill, setChecklistPrefill] = useState(null);
  const clearChecklistPrefill = useCallback(() => setChecklistPrefill(null), []);

  /**
   * The address chat is sending to the Landing Page analyzer — set by OpenPageAnalysisCard,
   * consumed once by AnalyzeForm.
   *
   * ⚠️ STATE, NOT panelData, AND NOT A URL PARAM. A panelData key the URL is never asked to hold is
   * DELETED a tick after it is set: the restore effect above rebuilds panelData from the query
   * string on every echo of our own replaceState. Giving it a query param instead would put the
   * owner's address in their address bar and re-fill the form on every refresh, long after they
   * moved on. A one-shot value held here, cleared on consumption, is the same shape as
   * checklistPrefill and has neither problem.
   *
   * ⚠️ AND NOT A WINDOW EVENT EITHER. The panel is lazily imported, so the first open races the
   * dispatch — the form would not be mounted to hear it. A value that WAITS to be read cannot
   * arrive early.
   */
  const [landingPrefill, setLandingPrefill] = useState(null);
  const clearLandingPrefill = useCallback(() => setLandingPrefill(null), []);

  // The first-run welcome tour. Owned here rather than by the chat panel
  // because it covers the WHOLE workspace: panels open over it (dimming it)
  // instead of squeezing it into the chat column, and the corner pill — which
  // lives in the platform layout, a different tree — has to stand down while
  // it's up.
  const [welcomeActive, setWelcomeActive] = useState(false);

  /**
   * Did the welcome come up because /auth/callback just CLAIMED a lead?
   *
   * ⚠️ IT IS THE ONE THING WE KNOW WITHOUT ASKING THE DATABASE, AND IT SAVES A
   * VISIBLE LOAD ON TWO BUTTONS. The callback only ever sends `?welcome=1` after
   * a successful claim, and a claim means Blot read this person's brand and page
   * before the account existed. So on that path the review cards are known to be
   * right on frame one, and WelcomeOverlay can render them instead of holding a
   * skeleton while SWR confirms what the URL already told us.
   *
   * False for the other doors in (OnboardingFlow's sessionStorage key, the
   * Reset welcome button), where we genuinely do not know yet and the skeleton
   * is the honest thing to show.
   */
  const [welcomeFromClaim, setWelcomeFromClaim] = useState(false);

  /**
   * Two ways in, because there are two ways to finish onboarding.
   *
   *   - sessionStorage, set by OnboardingFlow on its last step. Client to client,
   *     same tab.
   *   - `?welcome=1`, set by /auth/callback when it claims a /start lead. That
   *     account finished onboarding BEFORE it existed, so nothing client-side was
   *     ever running to leave a key behind — and a server redirect cannot write
   *     sessionStorage. The URL is the only channel that survives it.
   *
   * Both are read once and cleared, so a reload doesn't put the tour back up.
   * The parameter is stripped with replaceState rather than a router push: this
   * runs on the first paint of /home and a push here would re-render the whole
   * workspace to remove a query string nobody is looking at.
   */
  useEffect(() => {
    let fromStorage = false;
    try {
      if (sessionStorage.getItem("blot:welcomeFlow") === "true") {
        sessionStorage.removeItem("blot:welcomeFlow");
        fromStorage = true;
      }
    } catch {}

    let fromUrl = false;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get("welcome") === "1") {
        fromUrl = true;
        url.searchParams.delete("welcome");
        // ⚠️ `signup` IS LEFT ALONE. It is the Meta conversion rule's target and
        // the rule fires on the page load carrying it — stripping it client side
        // is exactly the thing the comment in auth/callback warns against.
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      }
    } catch {}

    if (fromStorage || fromUrl) setWelcomeActive(true);
    if (fromUrl) setWelcomeFromClaim(true);
  }, []);

  const dismissWelcome = useCallback(() => setWelcomeActive(false), []);
  const restartWelcome = useCallback(() => setWelcomeActive(true), []);

  const [newChatSignal, setNewChatSignal] = useState(0);
  // New chat is one of the two doors out of the welcome tour (the other is
  // "Go to chat"). Opening a panel deliberately is NOT — the tour stays up
  // behind it so the user can close the panel and keep going down the list.
  const triggerNewChat = useCallback(() => {
    setWelcomeActive(false);
    setNewChatSignal((s) => s + 1);
  }, []);

  // Chat-history bridge — the chat-history button (rendered beside the sidebar,
  // outside the chat panel's tree) bumps this signal; useChatOrchestration
  // listens and opens the HomeChatLibrary modal.
  const [librarySignal, setLibrarySignal] = useState(0);
  const triggerLibrary = useCallback(() => setLibrarySignal((s) => s + 1), []);

  // Producer for the panel→chat bridge (PlanPanel's openPlan calls this).
  const openConversation = useCallback((id) => {
    if (!id) return;
    setOpenConvRequest((prev) => ({ seq: (prev?.seq || 0) + 1, id }));
  }, []);

  const toggleMenu = useCallback(() => setIsMenuExpanded((v) => !v), []);

  const navigateToCampaign = useCallback((id, name = null) => {
    // Carry the name so the chat-scope chip shows it even for campaigns with no Blot DB row (external
    // Meta campaigns) — those can't be resolved from the campaigns list, so the name must ride along.
    openPanel("campaigns", { campaignId: id, campaignName: typeof name === "string" ? name : null });
  }, [openPanel]);

  // Backfill the scoped campaign's name from the detail page — the one surface EVERY open path
  // converges on (table click, chat card, deep link, notification, synthetic). Covers campaigns that
  // never rode a name in (opened by id only) and aren't in the campaigns list (external Meta, synthetic).
  // Guarded by campaignId so a late name resolution can't clobber a scope the user already moved off.
  const setChatScopeCampaignName = useCallback((campaignId, name) => {
    if (!campaignId || typeof name !== "string" || !name) return;
    setChatScope((prev) =>
      prev?.panel === "campaigns"
      && prev.campaignId === campaignId && prev.campaignName !== name
        ? { ...prev, campaignName: name }
        : prev,
    );
  }, []);

  return (
    <WorkspaceContext.Provider value={{
      activePanel, panelData, panelDataByPanel, openedPanels, openTick,
      canvasModal, openCanvasModal, closeCanvasModal,
      chatScope, isMenuExpanded, newChatSignal, librarySignal,
      activeConversationId, setActiveConversationId,
      openConvRequest, openConversation,
      checklistPrefill, setChecklistPrefill, clearChecklistPrefill,
      landingPrefill, setLandingPrefill, clearLandingPrefill,
      welcomeActive, welcomeFromClaim, dismissWelcome, restartWelcome,
      previousPanel: peekBack(trail), goBack,
      nextPanel: peekForward(trail), goForward,
      openPanel, closePanel, clearChatScope, toggleMenu, navigateToCampaign, setChatScopeCampaignName, triggerNewChat, triggerLibrary,
    }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  return (
    useContext(WorkspaceContext) || {
      openPanel: () => {},
      closePanel: () => {},
      goBack: () => {},
      goForward: () => {},
      previousPanel: null,
      nextPanel: null,
      openCanvasModal: () => {},
      closeCanvasModal: () => {},
      clearChatScope: () => {},
      setChatScopeCampaignName: () => {},
      dismissWelcome: () => {},
      restartWelcome: () => {},
      welcomeActive: false,
      welcomeFromClaim: false,
      triggerLibrary: () => {},
      setActiveConversationId: () => {},
      openConversation: () => {},
      openConvRequest: null,
      activePanel: null,
      chatScope: null,
      panelData: {},
      panelDataByPanel: {},
      canvasModal: null,
      openedPanels: [],
      openTick: 0,
      activeConversationId: null,
      // Same no-op default as checklistPrefill: a consumer rendered outside the provider reads
      // "nothing to prefill" rather than throwing on a missing clear function.
      landingPrefill: null,
      setLandingPrefill: () => {},
      clearLandingPrefill: () => {},
    }
  );
}
