"use client";

import { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useTutorial } from "@/contexts/TutorialContext";
import { FEATURE } from "@/lib/tutorial/tutorialSteps";
import { deriveChatScope } from "@/lib/workspace/panelScope";
import {
  EMPTY_TRAIL, EMPTY_PLACE, visit, land, stepBack, stepForward, clearTrail, peekBack, peekForward,
  subjectKey,
} from "@/lib/workspace/panelTrail";

const WorkspaceContext = createContext(null);

// "docs" is deliberately absent, which switches Guides off. applyPanel and the
// URL-restore effect both check this list, so it blocks every way in (deep link
// ?panel=docs, GuideLink, DocsPanel's own nav). Add "docs" to turn Guides on.
const VALID_PANELS = ["campaigns", "research", "products", "assets", "brandkit", "landing", "integrations", "settings", "plan"];

// The sidebar panels stay mounted once opened. Hiding them via display:none
// instead of unmounting keeps scroll, filters, SWR cache, and DOM state warm so
// re-opening is instant. Other panels mount and unmount.
const PERSISTENT_PANELS = new Set(["campaigns", "research", "products", "assets", "brandkit", "landing"]);

/**
 * "plan" and "integrations" are aliases, not panels.
 *
 * "plan" is the Campaigns panel's draft view. It is the id in deep links
 * (`?panel=plan&cid=…`), the chat's View Draft pill, and many chat cards.
 * "integrations" is the Integrations tab in Settings. It was its own panel until
 * 2026-09-14, and chat cards, guides, the Meta launch check and old links still
 * open it by that name. Both are rewritten here in one place.
 *
 * ⚠️ Both stay in VALID_PANELS. That list is what the URL restore checks, so
 * dropping an id would make those links open nothing.
 */
function resolvePanel(panel, data) {
  if (panel === "integrations") {
    return { panel: "settings", data: { ...(data || {}), tab: "integrations" } };
  }
  // Customer lists were the brand kit's Audience tab until 2026-09-30; old links follow them.
  if (panel === "brandkit" && (data?.tab === "audience" || data?.tab === "customers")) {
    return { panel: "settings", data: { ...data, tab: "audiences" } };
  }
  if (panel !== "plan") return { panel, data };
  const next = { ...(data || {}) };
  // A bare open ("show me my drafts") lands on the Drafts tab; an open with an
  // id opens that draft.
  if (next.campaignId) next.draftView = true;
  else next.listTab = "drafts";
  return { panel: "campaigns", data: next };
}

/**
 * The name the welcome tutorial locks a place by.
 *
 * ⚠️ The Integrations tab keeps the lock it had as a panel. Settings is never
 * locked (see ALWAYS_OPEN), so checking the panel alone would open Meta connect
 * before the tutorial's Meta step.
 */
function lockFeatureFor(panel, data) {
  return panel === "settings" && (data?.tab === "integrations" || data?.tab === "audiences") ? FEATURE.INTEGRATIONS : panel;
}

export function WorkspaceProvider({ children }) {
  /**
   * ⚠️ The welcome tutorial's gate, read here because applyPanel below is the
   * only door. Every way a panel can open (rail click, chat card, deep link,
   * browser Back, notification) converges on that one function.
   *
   * `isUnlocked` answers true for every feature on an account with no tutorial
   * running. See TutorialContext.
   */
  const { isUnlocked } = useTutorial();
  const isUnlockedRef = useRef(isUnlocked);
  useEffect(() => { isUnlockedRef.current = isUnlocked; });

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
  // row with the same panelData reference still re-trigger the prefill.
  // Sidebar-style openPanel("products") calls (no data arg) do NOT bump this,
  // preserving any local panel state the user has.
  const [openTick, setOpenTick] = useState(0);
  // Persistent panels that have been opened at least once this session. Used
  // by ContextPanel to know which panels to keep mounted in the DOM.
  const [openedPanels, setOpenedPanels] = useState([]);
  // chatScope is the sticky chat context — what Blot is "looking at" in chat.
  // Decoupled from activePanel so the user can dismiss the panel to reclaim
  // screen space while keeping the chat focused on the same campaign/product.
  // Shape: { panel: "campaigns", campaignId } | { panel: "products" } | null
  const [chatScope, setChatScope] = useState(null);
  // The chat's active conversation id, mirrored from useConversations.currentId
  // (the chat panel pushes it here). This is the RELIABLE identity for panels
  // that need to know which conversation is open — unlike useParams(), it
  // updates on new chat and on switches that use history.replaceState (which
  // does not re-fire Next's route params). null = a fresh, unsaved chat.
  const [activeConversationId, setActiveConversationId] = useState(null);
  // Panel→chat bridge: a panel asks the chat to switch to a specific
  // conversation. useChatOrchestration consumes this {seq, id} signal, and seq
  // bumps so re-requesting the same conversation still fires.
  const [openConvRequest, setOpenConvRequest] = useState(null);
  /**
   * Back/forward trail — { back, forward, current }, browser semantics. All the
   * transition rules live in lib/workspace/panelTrail so they're testable on
   * their own; this holds the state and replays what they hand back.
   *
   * It is the whole workspace's trail, not a panel stack. An entry is a place,
   * { panel, data, convId, view }, so a chat switch, a panel open, a sub-view
   * and a panel's own search are all steps on one line, like browser history.
   */
  const [trail, setTrail] = useState(EMPTY_TRAIL);
  /**
   * The instruction a panel is being handed to replay one of its own steps —
   * { seq, panel, view }. Bumped ONLY by back/forward, never by a live action.
   *
   * ⚠️ A counter, not the view alone. Stepping back to a place whose view is
   * null is a real instruction ("clear your search") and is indistinguishable
   * from "nothing to replay" by value, so the panel keys its effect off `seq`.
   */
  const [viewReplay, setViewReplay] = useState({ seq: 0, panel: null, view: null });
  const searchParams = useSearchParams();

  // Ref mirror so callbacks can read latest panelDataByPanel without being
  // re-created on every change (which would invalidate downstream useCallback
  // deps for every consumer).
  const panelDataByPanelRef = useRef(panelDataByPanel);
  useEffect(() => { panelDataByPanelRef.current = panelDataByPanel; });

  // Derived: every consumer reads `panelData` for the active panel.
  const panelData = panelDataByPanel[activePanel] ?? {};

  /**
   * The query string syncUrl last wrote.
   *
   * ⚠️ The App Router routes history.replaceState back through useSearchParams,
   * so every panel open re-enters the restore effect below carrying the URL it
   * just wrote, and that effect rebuilds panelData from the URL. Without skipping
   * our own echo, every key the URL does not hold is deleted a tick after it is
   * set. A real URL change (deep link, browser Back, another surface's own
   * replaceState) differs from what we wrote and still restores.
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
      /**
       * Opened to read ONE page's analysis, from the campaign that page belongs to, rather
       * than as the page tool. It carries a URL param instead of riding panelData alone
       * because a transient key does not survive a refresh, and a refresh that quietly turns
       * a focused read back into a browser is the panel changing what it is underneath them.
       */
      if (searchParams.get("only") === "1") restored.auditOnly = true;
      // An old ?panel=plan link resolves to the Campaigns panel's draft view,
      // exactly as a click would — see resolvePanel.
      const { panel, data: next } = resolvePanel(rawPanel, restored);
      /**
       * ⚠️ The second half of the tutorial's lock. This effect writes activePanel
       * directly rather than through applyPanel, so without this a bookmarked
       * `/home?panel=campaigns` would skip the gate. Checked on the resolved
       * panel and tab, because `?panel=plan` resolves to Campaigns and
       * `?panel=integrations` to a Settings tab. See lockFeatureFor.
       *
       * Leaves the parameter in the URL. Rewriting it here would fight the
       * restore on the first frame of a session.
       */
      if (!isUnlockedRef.current(lockFeatureFor(panel, next))) return;
      setActivePanel(panel);
      setPanelDataByPanel((prev) => ({ ...prev, [panel]: next }));
      // A URL restore is where the session STARTS, not a step within it — record it
      // as the current place so the first real navigation has something to go back
      // to, but never push it onto the back stack.
      //
      // ⚠️ Merged into the place, not substituted for it. Replacing the whole entry
      // would drop the conversation the owner is in.
      //
      // ⚠️ AND THE VIEW SURVIVES A MOVE WITHIN THE SAME PLACE. This effect does not
      // only run on a deep link: a panel writing its own sub-state with
      // replaceState (the campaign's ?tab=/?view=/?step=, the builder rail's
      // ?adset=/?ad=) re-enters it carrying a URL we did not write, which is
      // exactly the "real URL change" the echo guard above lets through. Nulling
      // the view there erased the step a click had just recorded a tick earlier,
      // so the back stack filled with "nothing was open in here" and Back walked
      // out to the rail's root from wherever the owner actually was. Same rule as
      // applyPanel: a view belongs to one place, so it is kept while the owner
      // stays in it and dropped when the link lands them somewhere else.
      setTrail((t) => {
        const base = t.current || EMPTY_PLACE;
        const staying = base.panel === panel && subjectKey({ data: next }) === subjectKey(base);
        return land(t, { ...base, panel, data: next, view: staying ? base.view : null });
      });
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
      if (data?.auditOnly) url.searchParams.set("only", "1");
      else url.searchParams.delete("only");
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
    /**
     * ⚠️ Where the welcome tutorial's lock is enforced. Read through a ref rather
     * than taken as a dependency, because consumers hold this callback in their
     * own useCallback deps and re-creating it on every step tick would
     * invalidate all of them.
     *
     * ⚠️ A refused open returns silently and writes no trail entry and no URL, or
     * Back would walk into a panel the owner was never allowed to reach.
     */
    if (!isUnlockedRef.current(rawPanel)) return;
    // "plan" resolves to the Campaigns panel's draft view — see resolvePanel.
    // Done BEFORE anything reads panel/data so the trail, the URL, and the chat
    // scope all record the panel the user actually ends up on.
    const { panel, data } =
      rawData === undefined && rawPanel === "plan"
        // A bare openPanel("plan") goes to the Drafts tab rather than restoring
        // whatever draft was last open.
        ? resolvePanel(rawPanel, {})
        : resolvePanel(rawPanel, rawData);
    // Preserve the panel's existing data when caller omits the data arg — this
    // is how the sidebar / chat-card "switch back" returns the user to their
    // last sub-view. Callers that mean "reset this panel" must pass {}.
    const nextData = data === undefined
      ? (panelDataByPanelRef.current[panel] ?? {})
      : (data ?? {});
    // The tab's own lock, checked once the tab is known. See lockFeatureFor.
    if (!isUnlockedRef.current(lockFeatureFor(panel, nextData))) return;
    // ⚠️ The panel's own view is dropped when the panel changes and kept when it
    // does not. A view belongs to one panel (the Ad Library's search term means
    // nothing on Campaigns), and keeping it within a panel lets a sub-view change
    // stack a step without claiming the search was cleared.
    setTrail((t) => {
      const base = t.current || EMPTY_PLACE;
      // ⚠️ Same rule as the URL restore above, and it has to be the SUBJECT, not
      // just the panel. A view belongs to one thing the panel is pointed at, so
      // opening campaign B from campaign A's Ad sets must drop A's view — the
      // detail remounts on the id and seeds itself from this entry, so a view
      // that travelled would land the owner on the wrong campaign's pane.
      const staying = base.panel === panel && subjectKey({ data: nextData }) === subjectKey(base);
      const entry = { ...base, panel, data: nextData, view: staying ? base.view : null };
      return record ? visit(t, entry) : land(t, entry);
    });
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

  /**
   * The conversation a back/forward step is steering the chat to.
   *
   * ⚠️ How a replay is told apart from a choice. The chat mirrors its current
   * conversation back through setActiveConversationId whatever moved it, so
   * without this a switch Back asked for would stack a step back to the place
   * just left. Consumed on arrival.
   */
  const replayConvRef = useRef(null);
  const activeConversationIdRef = useRef(null);

  /**
   * Put the owner in a place: the chat, the panel, and the panel's own view.
   *
   * The three are applied in that order deliberately. A panel's view can belong
   * to a conversation (the Ad Library keeps a result set per chat), so the chat
   * has to be moving before the panel is told what to show, or the panel would
   * replay its search against the conversation it is about to leave.
   */
  const applyPlace = useCallback((entry) => {
    if ((entry.convId || null) !== activeConversationIdRef.current) {
      if (entry.convId) {
        replayConvRef.current = entry.convId;
        setOpenConvRequest((prev) => ({ seq: (prev?.seq || 0) + 1, id: entry.convId }));
      }
      // A null conversation is an unsaved chat that no longer exists to return
      // to — see syncActiveConversation. Nothing records one, so nothing has to
      // replay one either.
    }

    if (entry.panel) {
      applyPanel(entry.panel, entry.data, { record: false });
    } else {
      // The place is "panel closed". Same teardown as closePanel, minus the
      // recording — this step is already accounted for on the stacks.
      setActivePanel(null);
      setChatScope(null);
      syncUrl(null, {});
    }

    // Hand the panel its view to replay. Bumped even when there is nothing to
    // replay, because "you had not searched anything here" is an instruction too.
    setViewReplay((v) => ({ seq: v.seq + 1, panel: entry.panel || null, view: entry.view || null }));
  }, [applyPanel, syncUrl]);

  // Step one place along the trail. Replays that entry explicitly so the owner
  // lands on exactly what they were looking at, not on that panel's latest state.
  // The trail transition and the replay are separate: stepBack/stepForward own
  // the stacks, applyPlace just puts the owner in what they hand back.
  const step = useCallback((take) => {
    const moved = take(trail);
    if (!moved) return;
    setTrail(moved.trail);
    applyPlace(moved.entry);
  }, [trail, applyPlace]);

  const goBack = useCallback(() => step(stepBack), [step]);
  const goForward = useCallback(() => step(stepForward), [step]);

  /**
   * A panel telling the trail what it is now showing.
   *
   *   recordView — the owner committed an action (submitted a search, chose a
   *                filter, changed the sort). Stacks a step.
   *   landView   — the panel arrived here on its own (its opening search, a
   *                conversation's results restoring, a replay landing). Updates
   *                where the owner is without claiming they moved.
   *
   * ⚠️ Both refuse a view from a panel the owner has left. A search can take 45
   * seconds and land after the owner opened Campaigns, which would file its
   * search term against a campaign.
   *
   * Neither re-renders the panel. The panel is telling the trail, not being
   * told. Only back/forward push a view the other way, through viewReplay.
   */
  const recordView = useCallback((panel, view) => {
    setTrail((t) => {
      const base = t.current;
      if (!base || base.panel !== panel) return t;
      return visit(t, { ...base, view: view || null });
    });
  }, []);

  const landView = useCallback((panel, view) => {
    setTrail((t) => {
      const base = t.current;
      if (!base || base.panel !== panel) return t;
      return land(t, { ...base, view: view || null });
    });
  }, []);

  /**
   * The chat's conversation, mirrored in and recorded as a step.
   *
   * ⚠️ A null conversation is not an address, in either direction. A fresh chat
   * has no id until its first message saves, so `null → id` is one conversation
   * gaining an identity, and `id → null` (New chat) leads somewhere that will not
   * exist later. Both land instead of stacking, because openConversation refuses
   * to open a null step and Back would go dead.
   */
  const syncActiveConversation = useCallback((id) => {
    const next = id ?? null;
    activeConversationIdRef.current = next;
    setActiveConversationId(next);
    const replaying = replayConvRef.current === next;
    if (replaying) replayConvRef.current = null;
    setTrail((t) => {
      const base = t.current || EMPTY_PLACE;
      if ((base.convId || null) === next) return t;
      if (!next || !base.convId || replaying) return land(t, { ...base, convId: next });
      // A deliberate switch. The panel's view described the chat being left —
      // the Ad Library shows a different result set per conversation — so it
      // does not travel to the new one.
      return visit(t, { ...base, convId: next, view: null });
    });
  }, []);

  // Wipe the whole trail. Only clearChatScope's explicit "drop this context"
  // calls this. Closing a panel is a place, not the end of the walk.
  const resetPanelTrail = useCallback(() => {
    setTrail((t) => (t === EMPTY_TRAIL ? t : clearTrail()));
  }, []);

  /**
   * ⚠️ Closing is a place, not the end of the trail. The trail covers the chat as
   * well, so clearing it here would throw away every conversation step behind
   * it. Recording the close means Back reopens the panel just shut.
   */
  const closePanel = useCallback(() => {
    setActivePanel(null);
    // Keep panelDataByPanel + openedPanels so persistent panels stay warm.
    setChatScope(null);
    setTrail((t) => {
      const base = t.current;
      if (!base) return t;
      return visit(t, { ...base, panel: null, data: {}, view: null });
    });
    syncUrl(null, {});
  }, [syncUrl]);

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

  /**
   * The address chat is sending to the Landing Page analyzer — set by OpenPageAnalysisCard,
   * consumed once by AnalyzeForm.
   *
   * ⚠️ State, not panelData, a URL param or a window event. A panelData key the URL does not
   * hold is deleted a tick after it is set (see the restore effect above). A query param would
   * re-fill the form on every refresh. The panel is lazily imported, so an event would fire before
   * the form mounts. A one-shot value held here, cleared on consumption, avoids all three.
   */
  const [landingPrefill, setLandingPrefill] = useState(null);
  const clearLandingPrefill = useCallback(() => setLandingPrefill(null), []);

  /**
   * A competitor ad the owner clicked, on its way into the composer — set by
   * CompetitorAdCard, consumed once by useChatInput.
   *
   * ⚠️ It carries a URL to fetch, not an image. Meta's creative urls are signed
   * and expire in days, so the composer pulls the bytes through our proxy and
   * re-hosts them. Same payload the drag path builds (researchDragData).
   *
   * ⚠️ State, not panelData and not a window event, for the same reasons as
   * landingPrefill above.
   */
  const [adToCopy, setAdToCopy] = useState(null);
  const clearAdToCopy = useCallback(() => setAdToCopy(null), []);

  const [newChatSignal, setNewChatSignal] = useState(0);
  /**
   * ⚠️ Locked during the tutorial. The walkthrough's script is derived from its
   * conversation being on screen, so a fresh chat mid-tour would strand the owner
   * in an empty thread with no way back.
   */
  const triggerNewChat = useCallback(() => {
    if (!isUnlockedRef.current(FEATURE.NEW_CHAT)) return;
    setNewChatSignal((s) => s + 1);
  }, []);

  // Chat-history bridge. The chat-history button (outside the chat panel's tree)
  // bumps this signal, and the chat opens the HomeChatLibrary modal. Locked
  // during the tutorial for the same reason as New chat.
  const [librarySignal, setLibrarySignal] = useState(0);
  const triggerLibrary = useCallback(() => {
    if (!isUnlockedRef.current(FEATURE.HISTORY)) return;
    setLibrarySignal((s) => s + 1);
  }, []);

  // Producer for the panel→chat bridge.
  const openConversation = useCallback((id) => {
    if (!id) return;
    setOpenConvRequest((prev) => ({ seq: (prev?.seq || 0) + 1, id }));
  }, []);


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

  /**
   * Blot is mid-build on a campaign, so the Campaigns panel can stand a row in for the
   * draft that does not exist yet. `{ productName }` while it runs, null otherwise.
   *
   * ⚠️ STATE, NOT AN EVENT, AND THAT DISTINCTION IS THE WHOLE BUG IT FIXES. This was a
   * `blot:campaign-building` window event, like `blot:chat-stop` next to it. That seam is
   * right for a COMMAND — fire once, act now — and wrong for a FACT that stays true for
   * three minutes: the chat dispatched it and then opened the panel, so on the main path
   * (panel closed, which is the entire reason the feature exists) the listener did not
   * exist yet and the only copy of the signal was gone. Live 2026-09-20.
   *
   * Held here because it outlives any one panel: read on every render by whoever is
   * mounted, at whatever point they mount, with no ordering to get wrong.
   */
  const [campaignBuilding, setCampaignBuilding] = useState(null);

  return (
    <WorkspaceContext.Provider value={{
      activePanel, panelData, panelDataByPanel, openedPanels, openTick,
      campaignBuilding, setCampaignBuilding,
      canvasModal, openCanvasModal, closeCanvasModal,
      chatScope, newChatSignal, librarySignal, isUnlocked,
      // ⚠️ The chat calls this setActiveConversationId and just mirrors its id in.
      // Underneath it is the trail's recorder, so chat code needs no back/forward logic.
      activeConversationId, setActiveConversationId: syncActiveConversation,
      openConvRequest, openConversation,
      landingPrefill, setLandingPrefill, clearLandingPrefill,
      adToCopy, setAdToCopy, clearAdToCopy,
      // The dock needs all three: what the two buttons would do, and where the
      // owner is standing, because a step is described by what CHANGES.
      previousPlace: peekBack(trail), goBack,
      nextPlace: peekForward(trail), goForward,
      currentPlace: trail.current,
      recordView, landView, viewReplay,
      openPanel, closePanel, clearChatScope, navigateToCampaign, setChatScopeCampaignName, triggerNewChat, triggerLibrary,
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
      previousPlace: null,
      nextPlace: null,
      currentPlace: null,
      recordView: () => {},
      landView: () => {},
      viewReplay: { seq: 0, panel: null, view: null },
      openCanvasModal: () => {},
      closeCanvasModal: () => {},
      clearChatScope: () => {},
      setChatScopeCampaignName: () => {},
      // Outside the provider nothing is locked, matching TutorialContext's fallback.
      isUnlocked: () => true,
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
      // A consumer rendered outside the provider reads "nothing to prefill"
      // rather than throwing on a missing clear function.
      landingPrefill: null,
      setLandingPrefill: () => {},
      clearLandingPrefill: () => {},
      adToCopy: null,
      setAdToCopy: () => {},
      clearAdToCopy: () => {},
    }
  );
}
