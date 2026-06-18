"use client";

import { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

const WorkspaceContext = createContext(null);

const VALID_PANELS = ["campaigns", "research", "products", "assets", "canvas", "brandkit", "defaults", "settings", "plan"];

// The 4 sidebar panels stay mounted once opened — hiding them via display:none
// instead of unmounting keeps scroll, filters, SWR cache, and DOM state warm so
// re-opening is instant. Other panels (chat-card / deep-link openers) mount and
// unmount as before.
const PERSISTENT_PANELS = new Set(["campaigns", "research", "products", "assets", "canvas", "brandkit", "plan"]);

export function WorkspaceProvider({ children }) {
  const [activePanel, setActivePanel] = useState(null);
  // Per-panel data. A hidden persistent panel must keep its own data (e.g. the
  // campaignId being viewed) so switching to another panel and back doesn't
  // wipe its sub-view.
  const [panelDataByPanel, setPanelDataByPanel] = useState({});
  // A chat creative being edited in an ISOLATED canvas session, separate from
  // the user's own canvas workspace. Shape: { imageUrl, chatEdit } | null. When
  // set, the canvas panel renders this creative instead of the workspace; it
  // deliberately never touches panelDataByPanel.canvas or the URL, so the user's
  // workspace + memory stays intact and reopenable from the sidebar.
  const [canvasEdit, setCanvasEdit] = useState(null);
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
  const [isMenuExpanded, setIsMenuExpanded] = useState(false);
  // The chat's active conversation id, mirrored from useConversations.currentId
  // (the chat panel pushes it here). This is the RELIABLE identity for panels
  // that need to know which conversation is open — unlike useParams(), it
  // updates on new chat and on switches that use history.replaceState (which
  // does not re-fire Next's route params). null = a fresh, unsaved chat.
  const [activeConversationId, setActiveConversationId] = useState(null);
  const searchParams = useSearchParams();

  // Ref mirror so callbacks can read latest panelDataByPanel without being
  // re-created on every change (which would invalidate downstream useCallback
  // deps for the 30+ consumers).
  const panelDataByPanelRef = useRef(panelDataByPanel);
  useEffect(() => { panelDataByPanelRef.current = panelDataByPanel; });

  // Derived: every consumer reads `panelData` for the active panel.
  const panelData = panelDataByPanel[activePanel] ?? {};

  // Sync panel state from URL (on mount and when searchParams change via router.push)
  useEffect(() => {
    const panel = searchParams.get("panel");
    if (panel && VALID_PANELS.includes(panel)) {
      const cid = searchParams.get("cid");
      const pid = searchParams.get("pid");
      const aid = searchParams.get("aid");
      const tab = searchParams.get("tab");
      const section = searchParams.get("section");
      const next = {};
      if (cid) {
        next.campaignId = cid;
        if (panel === "campaigns") setChatScope({ panel: "campaigns", campaignId: cid });
      } else if (pid) {
        next.planId = pid;
      } else if (panel === "products") {
        setChatScope({ panel: "products" });
      }
      // Canvas source asset — lets the studio restore its session after a refresh.
      if (aid) next.assetId = aid;
      if (tab) next.tab = tab;
      if (section) next.section = section;
      setActivePanel(panel);
      setPanelDataByPanel((prev) => {
        // The canvas workspace seed (a signed source-image URL) lives only in
        // memory — a signed URL can't ride in the address bar, so the URL carries
        // just `aid` for asset-backed sessions. Next.js patches
        // history.replaceState, so syncUrl re-fires this effect; without this,
        // rebuilding canvas data from the URL alone would wipe a memory-only
        // canvas (which has no `aid`) and the image would vanish. Preserve the
        // non-URL imageUrl, but drop it when the URL points at an asset session
        // (`aid`), which is a different source. (Chat-creative edits live in
        // canvasEdit, not here, so they never need URL preservation.)
        const existing = prev[panel] || {};
        if (panel === "canvas" && !next.assetId && existing.imageUrl) {
          next.imageUrl = existing.imageUrl;
        }
        return { ...prev, [panel]: next };
      });
      if (PERSISTENT_PANELS.has(panel)) {
        setOpenedPanels((prev) => (prev.includes(panel) ? prev : [...prev, panel]));
      }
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
      // Canvas source asset id — so a refresh can restore the editing session.
      if (data?.assetId) url.searchParams.set("aid", data.assetId);
      else url.searchParams.delete("aid");
      // Optional deep-link to a tab inside the campaign details page. When
      // unset, leave any existing tab param alone so CampaignDetailContent's
      // own URL sync can manage it.
      if (data?.tab) url.searchParams.set("tab", data.tab);
      if (data?.section) url.searchParams.set("section", data.section);
      else if (panel !== "defaults") url.searchParams.delete("section");
    } else {
      url.searchParams.delete("panel");
      url.searchParams.delete("cid");
      url.searchParams.delete("aid");
      url.searchParams.delete("tab");
      url.searchParams.delete("section");
      url.searchParams.delete("view");
    }
    window.history.replaceState(null, "", url.toString());
  }, []);

  const openPanel = useCallback((panel, data) => {
    if (!VALID_PANELS.includes(panel)) return;
    // Opening the canvas through the normal path (sidebar, asset pick) always
    // means "show my workspace" — drop any in-flight chat-creative edit so the
    // workspace wins.
    if (panel === "canvas") setCanvasEdit(null);
    // Preserve the panel's existing data when caller omits the data arg — this
    // is how the sidebar / chat-card "switch back" returns the user to their
    // last sub-view. Callers that mean "reset this panel" must pass {}.
    const nextData = data === undefined
      ? (panelDataByPanelRef.current[panel] ?? {})
      : (data ?? {});
    setActivePanel(panel);
    setPanelDataByPanel((prev) => ({ ...prev, [panel]: nextData }));
    if (data !== undefined) setOpenTick((t) => t + 1);
    if (PERSISTENT_PANELS.has(panel)) {
      setOpenedPanels((prev) => (prev.includes(panel) ? prev : [...prev, panel]));
    }
    syncUrl(panel, nextData);
    if (panel === "campaigns" && nextData.campaignId) {
      setChatScope({ panel: "campaigns", campaignId: nextData.campaignId });
    } else if (panel === "products") {
      setChatScope({ panel: "products" });
    }
  }, [syncUrl]);

  const closePanel = useCallback(() => {
    setActivePanel(null);
    // Keep panelDataByPanel + openedPanels — persistent panels stay warm.
    // Drop any chat-creative edit so reopening the canvas shows the workspace.
    setCanvasEdit(null);
    setChatScope(null);
    syncUrl(null, {});
  }, [syncUrl]);

  // Open the canvas to edit a single chat creative in isolation. Unlike
  // openPanel("canvas", …), this never writes the persistent canvas workspace
  // slot or the URL — the workspace stays exactly as the user left it and is one
  // sidebar click away. Bumps openTick so the studio re-seeds on repeat edits.
  const openCreativeEdit = useCallback((data) => {
    setCanvasEdit(data || null);
    setActivePanel("canvas");
    setOpenTick((t) => t + 1);
    setOpenedPanels((prev) => (prev.includes("canvas") ? prev : [...prev, "canvas"]));
  }, []);

  const clearChatScope = useCallback(() => {
    setChatScope(null);
    setActivePanel((prev) => {
      if (prev === "campaigns" || prev === "products") {
        // Dismissing the chat scope chip is an explicit "drop this context"
        // signal — clear the panel's sub-view too so reopening shows the root.
        setPanelDataByPanel((data) => ({ ...data, [prev]: {} }));
        syncUrl(null, {});
        return null;
      }
      return prev;
    });
  }, [syncUrl]);

  // Checklist prefill bridge — set from GettingStartedChecklist, consumed by PersistentChatPanel
  const [checklistPrefill, setChecklistPrefill] = useState(null);
  const clearChecklistPrefill = useCallback(() => setChecklistPrefill(null), []);

  const [newChatSignal, setNewChatSignal] = useState(0);
  const triggerNewChat = useCallback(() => setNewChatSignal((s) => s + 1), []);

  // Chat-history bridge — the chat-history button (rendered beside the sidebar,
  // outside the chat panel's tree) bumps this signal; useChatOrchestration
  // listens and opens the HomeChatLibrary modal.
  const [librarySignal, setLibrarySignal] = useState(0);
  const triggerLibrary = useCallback(() => setLibrarySignal((s) => s + 1), []);

  const toggleMenu = useCallback(() => setIsMenuExpanded((v) => !v), []);

  const navigateToCampaign = useCallback((id) => {
    openPanel("campaigns", { campaignId: id });
  }, [openPanel]);

  return (
    <WorkspaceContext.Provider value={{
      activePanel, panelData, panelDataByPanel, openedPanels, openTick,
      canvasEdit, openCreativeEdit,
      chatScope, isMenuExpanded, newChatSignal, librarySignal,
      activeConversationId, setActiveConversationId,
      checklistPrefill, setChecklistPrefill, clearChecklistPrefill,
      openPanel, closePanel, clearChatScope, toggleMenu, navigateToCampaign, triggerNewChat, triggerLibrary,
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
      openCreativeEdit: () => {},
      clearChatScope: () => {},
      triggerLibrary: () => {},
      setActiveConversationId: () => {},
      activePanel: null,
      chatScope: null,
      panelData: {},
      panelDataByPanel: {},
      canvasEdit: null,
      openedPanels: [],
      openTick: 0,
      activeConversationId: null,
    }
  );
}
