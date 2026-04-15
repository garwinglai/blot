"use client";

import { createContext, useContext, useState, useCallback, useEffect } from "react";
import { useSearchParams } from "next/navigation";

const WorkspaceContext = createContext(null);

const VALID_PANELS = ["campaigns", "products", "assets", "brandkit", "settings", "plan"];

export function WorkspaceProvider({ children }) {
  const [activePanel, setActivePanel] = useState(null);
  const [panelData, setPanelData] = useState({});
  const [isMenuExpanded, setIsMenuExpanded] = useState(false);
  const searchParams = useSearchParams();

  // Sync panel state from URL (on mount and when searchParams change via router.push)
  useEffect(() => {
    const panel = searchParams.get("panel");
    if (panel && VALID_PANELS.includes(panel)) {
      setActivePanel(panel);
      const cid = searchParams.get("cid");
      const pid = searchParams.get("pid");
      if (cid) setPanelData({ campaignId: cid });
      else if (pid) setPanelData({ planId: pid });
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
    } else {
      url.searchParams.delete("panel");
      url.searchParams.delete("cid");
    }
    window.history.replaceState(null, "", url.toString());
  }, []);

  const openPanel = useCallback((panel, data = {}) => {
    if (!VALID_PANELS.includes(panel)) return;
    setActivePanel(panel);
    setPanelData(data);
    syncUrl(panel, data);
  }, [syncUrl]);

  const closePanel = useCallback(() => {
    setActivePanel(null);
    setPanelData({});
    syncUrl(null, {});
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
      activePanel, panelData, isMenuExpanded, newChatSignal,
      checklistPrefill, setChecklistPrefill, clearChecklistPrefill,
      openPanel, closePanel, toggleMenu, navigateToCampaign, triggerNewChat,
    }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  return useContext(WorkspaceContext) || { openPanel: () => {}, closePanel: () => {}, activePanel: null };
}
