"use client";

import { createContext, useContext, useState, useCallback, useEffect } from "react";

const WorkspaceContext = createContext(null);

const VALID_PANELS = ["campaigns", "analytics", "assets", "canvas", "brandkit", "settings"];

export function WorkspaceProvider({ children }) {
  const [activePanel, setActivePanel] = useState(null);
  const [panelData, setPanelData] = useState({});
  const [isMenuExpanded, setIsMenuExpanded] = useState(false);

  // Hydrate from URL on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const panel = params.get("panel");
    if (panel && VALID_PANELS.includes(panel)) {
      setActivePanel(panel);
      const cid = params.get("cid");
      if (cid) setPanelData({ campaignId: cid });
    }
  }, []);

  const syncUrl = useCallback((panel, data) => {
    const url = new URL(window.location.href);
    if (panel) {
      url.searchParams.set("panel", panel);
      if (data?.campaignId) url.searchParams.set("cid", data.campaignId);
      else url.searchParams.delete("cid");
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

  const [newChatSignal, setNewChatSignal] = useState(0);
  const triggerNewChat = useCallback(() => setNewChatSignal((s) => s + 1), []);

  const toggleMenu = useCallback(() => setIsMenuExpanded((v) => !v), []);

  const navigateToCampaign = useCallback((id) => {
    openPanel("campaigns", { campaignId: id });
  }, [openPanel]);

  return (
    <WorkspaceContext.Provider value={{
      activePanel, panelData, isMenuExpanded, newChatSignal,
      openPanel, closePanel, toggleMenu, navigateToCampaign, triggerNewChat,
    }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  return useContext(WorkspaceContext) || {};
}
