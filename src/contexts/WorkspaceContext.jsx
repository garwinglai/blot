"use client";

import { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useTutorial } from "@/contexts/TutorialContext";
import { FEATURE } from "@/lib/tutorial/tutorialSteps";
import { deriveChatScope } from "@/lib/workspace/panelScope";
import {
  EMPTY_TRAIL, EMPTY_PLACE, visit, land, stepBack, stepForward, clearTrail, peekBack, peekForward,
} from "@/lib/workspace/panelTrail";

const WorkspaceContext = createContext(null);

// "docs" is deliberately absent — Guides is switched off for now. The panel and
// its guides still exist on disk; dropping the id here is the single gate that
// blocks every way in (deep link ?panel=docs, GuideLink, DocsPanel's own nav),
// because applyPanel and the URL-restore effect both check this list. Put "docs"
// back to turn Guides on again.
const VALID_PANELS = ["campaigns", "research", "products", "assets", "brandkit", "landing", "integrations", "settings", "plan"];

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
  /**
   * ⚠️ THE WELCOME TUTORIAL'S GATE, READ HERE BECAUSE applyPanel BELOW IS THE
   * ONLY DOOR. Every way a panel can open — a rail click, a chat card, a deep
   * link, browser Back, a notification — converges on that one function, so
   * asking the question there is what makes the lock real rather than six
   * disabled buttons with the URL still working behind them.
   *
   * `isUnlocked` answers true for every feature on an account with no tutorial
   * running, which is every account that existed before this shipped. See
   * TutorialContext.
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
  /**
   * Back/forward trail — { back, forward, current }, browser semantics. All the
   * transition rules live in lib/workspace/panelTrail so they're testable on
   * their own; this holds the state and replays what they hand back.
   *
   * ⚠️ IT IS THE WHOLE WORKSPACE'S TRAIL NOW, NOT THE PANEL STACK. An entry is a
   * PLACE — { panel, data, convId, view } — so a chat switch, a panel open, a
   * sub-view and a panel's own search are all steps on one line the owner walks,
   * exactly as a browser's history is one line across every kind of link. It
   * used to record { panel, data } alone, which made every action a panel took
   * on itself invisible: two different Ad Library searches were the same place.
   */
  const [trail, setTrail] = useState(EMPTY_TRAIL);
  /**
   * The instruction a panel is being handed to replay one of its own steps —
   * { seq, panel, view }. Bumped ONLY by back/forward, never by a live action.
   *
   * ⚠️ A COUNTER, NOT THE VIEW ALONE. Stepping back to a place whose view is
   * null is a real instruction ("clear your search") and is indistinguishable
   * from "nothing to replay" by value, so the panel keys its effect off `seq`.
   */
  const [viewReplay, setViewReplay] = useState({ seq: 0, panel: null, view: null });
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
      /**
       * ⚠️ THE SECOND HALF OF THE TUTORIAL'S LOCK, AND IT IS NOT OPTIONAL. This
       * effect writes activePanel DIRECTLY rather than through applyPanel — it
       * is a restore, not a step — so the guard there does not cover it, and a
       * bookmarked `/home?panel=campaigns` would walk straight past the gate on
       * the first paint. Checked on the RESOLVED panel, because `?panel=plan`
       * resolves to Campaigns and it is Campaigns that is locked.
       *
       * Deliberately leaves the parameter in the URL. Rewriting it here would
       * fight the restore on the very first frame of a session, and the
       * workspace is locked anyway.
       */
      if (!isUnlockedRef.current(panel)) return;
      setActivePanel(panel);
      setPanelDataByPanel((prev) => ({ ...prev, [panel]: next }));
      // A URL restore is where the session STARTS, not a step within it — record it
      // as the current place so the first real navigation has something to go back
      // to, but never push it onto the back stack.
      //
      // ⚠️ MERGED INTO THE PLACE, NOT SUBSTITUTED FOR IT. A place carries the chat
      // and the panel's own view as well as the panel; replacing the whole entry
      // here would drop the conversation the owner is in, and Back would then
      // offer to return them to a chat it thinks they were never in.
      setTrail((t) => land(t, { ...(t.current || EMPTY_PLACE), panel, data: next, view: null }));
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
    /**
     * ⚠️ THE ONE PLACE THE WELCOME TUTORIAL'S LOCK IS ENFORCED. Read through a
     * ref rather than taken as a dependency: this callback is the identity 30+
     * consumers hold in their own useCallback deps, and re-creating it every
     * time a step ticks would invalidate all of them for a value that changes
     * eight times in an account's life.
     *
     * ⚠️ IT RETURNS SILENTLY AND WRITES NOTHING — no trail entry, no URL. A
     * refused open must leave no trace, or Back would walk into a panel the
     * owner was never allowed to reach.
     */
    if (!isUnlockedRef.current(rawPanel)) return;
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
    //
    // ⚠️ THE PANEL'S OWN VIEW IS DROPPED WHEN THE PANEL CHANGES, AND KEPT WHEN IT
    // DOES NOT. A view belongs to one panel — the Ad Library's search term means
    // nothing on Campaigns — so carrying it across would make two visits to
    // Campaigns look like different places for a reason nobody can see. Keeping
    // it within a panel is what lets a sub-view change (a tab) stack a step
    // without also claiming the search was cleared.
    setTrail((t) => {
      const base = t.current || EMPTY_PLACE;
      const entry = { ...base, panel, data: nextData, view: base.panel === panel ? base.view : null };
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
   * ⚠️ IT IS HOW A REPLAY IS TOLD APART FROM A CHOICE. The chat mirrors its
   * current conversation back through setActiveConversationId whatever moved it,
   * so without this the switch that Back just asked for would arrive looking
   * exactly like the owner picking a chat from the library — and stack a step
   * back to the place they had only just left. Consumed on arrival.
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
   * ⚠️ BOTH REFUSE A VIEW FROM A PANEL THE OWNER HAS LEFT. A search can take 45
   * seconds; it can land long after the owner opened Campaigns, and writing its
   * view onto the current place would file the Ad Library's search term against
   * a campaign and corrupt every step taken after it.
   *
   * ⚠️ NEITHER RE-RENDERS THE PANEL. The panel already has this state — it is
   * telling the trail, not being told. Only back/forward push a view the other
   * way, through viewReplay.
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
   * ⚠️ A NULL CONVERSATION IS NOT AN ADDRESS, IN EITHER DIRECTION. A fresh chat
   * has no id until its first message saves, so `null → id` is one conversation
   * gaining an identity rather than a move between two; and `id → null` (New
   * chat) leads somewhere that will not exist by the time anyone walks back to
   * it. Both LAND instead of stacking. Recording them would put a step on the
   * stack that openConversation refuses to open, and Back would go dead.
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

  // Wipe the whole trail. Nothing in normal use calls this any more: closing a
  // panel is a place, not the end of the walk. Kept for the one case that really
  // does end a session's history — clearChatScope's explicit "drop this context".
  const resetPanelTrail = useCallback(() => {
    setTrail((t) => (t === EMPTY_TRAIL ? t : clearTrail()));
  }, []);

  /**
   * ⚠️ CLOSING IS A PLACE NOW, NOT THE END OF THE TRAIL. It used to clear both
   * stacks, on the reasoning that the trail was the panel stack and a closed
   * panel meant there was no stack. The trail covers the chat as well now, so
   * clearing here would throw away every conversation step behind it — and the
   * owner would lose their way back for having tidied the screen. Recording the
   * close instead means Back reopens the panel they just shut, which is what a
   * browser would do.
   */
  const closePanel = useCallback(() => {
    setActivePanel(null);
    // Keep panelDataByPanel + openedPanels — persistent panels stay warm. (The
    // Plans panel still reopens to its list; that reset lives in openPanel so it
    // covers every open path, not just close→reopen.)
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
   * ⚠️ THE `checklistPrefill` BRIDGE IS GONE WITH THE CHECKLIST THAT OWNED IT.
   * It carried { key, prompt } from the Getting Started pill to the composer so
   * the item could be ticked when the message was actually sent. Its one other
   * caller (the Report tab's "ask Blot" CTA) uses the `blot:chat-prefill` window
   * event, which useChatOrchestration has always listened for and which every
   * other panel already uses.
   */

  /**
   * The address chat is sending to the Landing Page analyzer — set by OpenPageAnalysisCard,
   * consumed once by AnalyzeForm.
   *
   * ⚠️ STATE, NOT panelData, AND NOT A URL PARAM. A panelData key the URL is never asked to hold is
   * DELETED a tick after it is set: the restore effect above rebuilds panelData from the query
   * string on every echo of our own replaceState. Giving it a query param instead would put the
   * owner's address in their address bar and re-fill the form on every refresh, long after they
   * moved on. A one-shot value held here, cleared on consumption, has neither problem.
   *
   * ⚠️ AND NOT A WINDOW EVENT EITHER. The panel is lazily imported, so the first open races the
   * dispatch — the form would not be mounted to hear it. A value that WAITS to be read cannot
   * arrive early.
   */
  const [landingPrefill, setLandingPrefill] = useState(null);
  const clearLandingPrefill = useCallback(() => setLandingPrefill(null), []);

  /**
   * A competitor ad the owner clicked, on its way into the composer — set by
   * CompetitorAdCard, consumed once by useChatInput.
   *
   * ⚠️ IT CARRIES A URL TO FETCH, NOT AN IMAGE. Meta's creative urls are signed
   * and expire in days, and the image models fetch reference urls themselves, so
   * the composer has to pull the bytes through our proxy and re-host them before
   * they are worth anything. Same payload the DRAG path already builds
   * (researchDragData), so both routes end up in one place.
   *
   * ⚠️ STATE, NOT panelData, AND NOT A WINDOW EVENT — the same two reasons as
   * landingPrefill above. A panelData key the URL never holds is deleted a tick
   * after it is set, and an event dispatched at a lazily-imported consumer
   * arrives before it is mounted. A value that WAITS to be read cannot arrive
   * early.
   */
  const [adToCopy, setAdToCopy] = useState(null);
  const clearAdToCopy = useCallback(() => setAdToCopy(null), []);

  /**
   * ⚠️ THE FIRST-RUN TOUR IS NOT AN OVERLAY ANY MORE AND THIS STATE IS GONE WITH
   * IT. `welcomeActive`, `welcomeFromClaim`, the `?welcome=1` reader and the
   * sessionStorage key all lived here to raise a card that covered the chat
   * column. The welcome tutorial IS the chat now: a real conversation titled
   * "Welcome tutorial" whose scripted half renders from lib/tutorial. What used
   * to be "is the tour up" is `useTutorial().active`, which is answered by the
   * database rather than by a URL parameter — so it survives a reload, a second
   * device, and a session that never went through /auth/callback at all.
   *
   * `?welcome=1` is still sent by the callback and is now simply ignored. It
   * costs nothing, and stripping it would put a history write on the first paint
   * of /home for no one's benefit.
   */

  const [newChatSignal, setNewChatSignal] = useState(0);
  /**
   * ⚠️ LOCKED DURING THE TUTORIAL. The walkthrough lives in one conversation and
   * its script is derived from that conversation being the one on screen, so
   * starting a fresh chat mid-tour would leave the owner in an empty thread with
   * a composer they are not allowed to type in and no way back.
   */
  const triggerNewChat = useCallback(() => {
    if (!isUnlockedRef.current(FEATURE.NEW_CHAT)) return;
    setNewChatSignal((s) => s + 1);
  }, []);

  // Chat-history bridge — the chat-history button (rendered beside the sidebar,
  // outside the chat panel's tree) bumps this signal; useChatOrchestration
  // listens and opens the HomeChatLibrary modal. Locked during the tutorial for
  // the same reason as New chat.
  const [librarySignal, setLibrarySignal] = useState(0);
  const triggerLibrary = useCallback(() => {
    if (!isUnlockedRef.current(FEATURE.HISTORY)) return;
    setLibrarySignal((s) => s + 1);
  }, []);

  // Producer for the panel→chat bridge (PlanPanel's openPlan calls this).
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

  return (
    <WorkspaceContext.Provider value={{
      activePanel, panelData, panelDataByPanel, openedPanels, openTick,
      canvasModal, openCanvasModal, closeCanvasModal,
      chatScope, newChatSignal, librarySignal, isUnlocked,
      // ⚠️ THE CHAT STILL CALLS THIS setActiveConversationId AND STILL JUST
      // MIRRORS ITS id IN. It is the trail's recorder underneath, which is why
      // no chat code had to learn about back/forward: the one funnel every
      // conversation change already went through is the one that stacks the step.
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
      // Same reasoning as TutorialContext's fallback: outside the provider the
      // answer is "nothing is locked", never "everything is".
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
