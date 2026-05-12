"use client";

import { createContext, useContext, useState, useCallback, useEffect } from "react";
import { useSearchParams } from "next/navigation";

const WorkspaceContext = createContext(null);

const VALID_PANELS = ["campaigns", "products", "assets", "brandkit", "defaults", "settings", "plan"];

export function WorkspaceProvider({ children }) {
  const [activePanel, setActivePanel] = useState(null);
  const [panelData, setPanelData] = useState({});
  // chatScope is the sticky chat context — what Blot is "looking at" in chat.
  // Decoupled from activePanel so the user can dismiss the panel to reclaim
  // screen space while keeping the chat focused on the same campaign/product.
  // Shape: { panel: "campaigns", campaignId } | { panel: "products" } | null
  const [chatScope, setChatScope] = useState(null);
  const [isMenuExpanded, setIsMenuExpanded] = useState(false);
  const searchParams = useSearchParams();

  // Sync panel state from URL (on mount and when searchParams change via router.push)
  useEffect(() => {
    const panel = searchParams.get("panel");
    if (panel && VALID_PANELS.includes(panel)) {
      setActivePanel(panel);
      const cid = searchParams.get("cid");
      const pid = searchParams.get("pid");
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
      if (tab) next.tab = tab;
      if (section) next.section = section;
      setPanelData(next);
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
      else if (panel !== "defaults") url.searchParams.delete("section");
    } else {
      url.searchParams.delete("panel");
      url.searchParams.delete("cid");
      url.searchParams.delete("tab");
      url.searchParams.delete("section");
      url.searchParams.delete("view");
    }
    window.history.replaceState(null, "", url.toString());
  }, []);

  const openPanel = useCallback((panel, data = {}) => {
    if (!VALID_PANELS.includes(panel)) return;
    setActivePanel(panel);
    setPanelData(data);
    syncUrl(panel, data);
    // Sync chatScope only for context-bearing panels. Opening brandkit/assets/
    // settings does NOT change scope — user stays focused on whatever they
    // were chatting about.
    if (panel === "campaigns" && data.campaignId) {
      setChatScope({ panel: "campaigns", campaignId: data.campaignId });
    } else if (panel === "products") {
      setChatScope({ panel: "products" });
    }
  }, [syncUrl]);

  const closePanel = useCallback(() => {
    setActivePanel(null);
    setPanelData({});
    setChatScope(null);
    syncUrl(null, {});
  }, [syncUrl]);

  const clearChatScope = useCallback(() => {
    setChatScope(null);
    // Also close the panel if it's the same context the user is dismissing,
    // so the workspace state matches the chip state.
    setActivePanel((prev) => {
      if (prev === "campaigns" || prev === "products") {
        setPanelData({});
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

  const toggleMenu = useCallback(() => setIsMenuExpanded((v) => !v), []);

  const navigateToCampaign = useCallback((id) => {
    openPanel("campaigns", { campaignId: id });
  }, [openPanel]);

  return (
    <WorkspaceContext.Provider value={{
      activePanel, panelData, chatScope, isMenuExpanded, newChatSignal,
      checklistPrefill, setChecklistPrefill, clearChecklistPrefill,
      openPanel, closePanel, clearChatScope, toggleMenu, navigateToCampaign, triggerNewChat,
    }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  return useContext(WorkspaceContext) || { openPanel: () => {}, closePanel: () => {}, clearChatScope: () => {}, activePanel: null, chatScope: null };
}
