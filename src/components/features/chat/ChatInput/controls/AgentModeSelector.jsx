"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { AGENTS, AGENT_ORDER } from "@/constants/agents";
import { useAgent } from "@/contexts/AgentContext";

const AGENT_COLORS = {
  plum: "#b89ad4",
  paper: "#e8e4de",
  apricot: "#eda898",
};

export default function AgentModeSelector() {
  const { currentAgent, agentConfig, setAgent, autoSwitch, setAutoSwitchPreference } = useAgent();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [isOpen]);

  if (!agentConfig) return null;

  const color = AGENT_COLORS[agentConfig.color] || "#999";

  return (
    <div className="relative inline-flex" ref={ref}>
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="flex items-bottom gap-1.5 text-[11px] select-none cursor-pointer transition-colors"
      >
        <span className="font-medium" style={{ color }}>{agentConfig.label} mode</span>
        <span className="hidden sm:inline text-[10px] text-slate/60 ml-0.5">Shift + Tab to switch</span>
      </button>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.12 }}
            className="absolute bottom-full left-0 mb-2 w-44 bg-ink border border-slate/20 rounded-lg shadow-lg overflow-hidden z-[9999]"
          >
            {AGENT_ORDER.map((id) => {
              const agent = AGENTS[id];
              const isActive = id === currentAgent;
              const agentColor = AGENT_COLORS[agent.color] || "#999";
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => { setAgent(id); setIsOpen(false); }}
                  className={`flex items-center gap-2 w-full px-3 py-2 text-xs text-left transition-colors ${isActive ? "bg-white/5" : "hover:bg-white/5"
                    }`}
                  style={{ color: isActive ? agentColor : "rgba(255,255,255,0.5)" }}
                >
                  <span className="font-medium">{agent.label}</span>
                  {isActive && (
                    <span className="ml-auto text-[10px] opacity-60">active</span>
                  )}
                </button>
              );
            })}
            <div className="border-t border-slate/15 px-3 py-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSwitch}
                  onChange={(e) => setAutoSwitchPreference(e.target.checked)}
                  className="w-3 h-3 rounded accent-plum"
                />
                <span className="text-[11px] text-slate/40">Auto-switch</span>
              </label>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
