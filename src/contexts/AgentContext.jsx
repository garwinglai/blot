"use client";

import { createContext, useContext, useState, useCallback, useEffect } from "react";
import { AGENT_ORDER, DEFAULT_AGENT, AGENTS } from "@/constants/agents";

const AgentContext = createContext(null);

const AUTO_SWITCH_KEY = "blot_auto_switch_agents";

export function AgentProvider({ children }) {
  const [currentAgent, setCurrentAgent] = useState(DEFAULT_AGENT);
  const [autoSwitch, setAutoSwitch] = useState(false);

  // Load auto-switch preference from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(AUTO_SWITCH_KEY);
      if (stored === "true") setAutoSwitch(true);
    } catch (_) {}
  }, []);

  const setAgent = useCallback((id) => {
    if (AGENTS[id]) setCurrentAgent(id);
  }, []);

  const cycleAgent = useCallback(() => {
    setCurrentAgent((prev) => {
      const idx = AGENT_ORDER.indexOf(prev);
      return AGENT_ORDER[(idx + 1) % AGENT_ORDER.length];
    });
  }, []);

  const restoreAgent = useCallback((conversationMetadata, hasMessages = false) => {
    const agentType = conversationMetadata?.agent_type;
    if (agentType && AGENTS[agentType]) {
      setCurrentAgent(agentType);
    } else if (hasMessages) {
      // Existing conversation without agent_type = pre-agent-system, default to blottie
      setCurrentAgent(DEFAULT_AGENT);
    }
    // New conversation (no messages yet) → keep current selection (goHome/newChat reset to blottie explicitly)
  }, []);

  const setAutoSwitchPreference = useCallback((value) => {
    setAutoSwitch(value);
    try {
      localStorage.setItem(AUTO_SWITCH_KEY, String(value));
    } catch (_) {}
  }, []);

  return (
    <AgentContext.Provider
      value={{
        currentAgent,
        agentConfig: AGENTS[currentAgent],
        setAgent,
        cycleAgent,
        restoreAgent,
        autoSwitch,
        setAutoSwitchPreference,
      }}
    >
      {children}
    </AgentContext.Provider>
  );
}

export function useAgent() {
  return useContext(AgentContext) || {};
}
