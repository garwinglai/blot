"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  SparklesIcon,
  DocumentTextIcon,
  LightBulbIcon,
  ChartBarIcon,
} from "@heroicons/react/24/outline";
import { AGENTS, AGENT_ORDER } from "@/constants/agents";
import { useAgent } from "@/contexts/AgentContext";

const ICONS = {
  SparklesIcon,
  DocumentTextIcon,
  LightBulbIcon,
  ChartBarIcon,
};

/* Minimal, on-brand styling — no per-agent color variation */

export default function AgentBadge() {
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

  const Icon = ICONS[agentConfig.icon];

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium border border-slate/30 text-slate/70 rounded-lg transition-colors cursor-pointer hover:bg-slate/10 hover:text-slate"
        aria-label={`Current agent: ${agentConfig.label}`}
      >
        {Icon && <Icon className="w-3.5 h-3.5" />}
        <span className="text-left whitespace-nowrap">{agentConfig.shortLabel}</span>
      </button>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.12 }}
            className="absolute bottom-full left-0 mb-2 w-44 bg-ink border border-slate/30 rounded-lg shadow-lg overflow-hidden z-[9999]"
          >
            {AGENT_ORDER.map((id) => {
              const agent = AGENTS[id];
              const AgentIcon = ICONS[agent.icon];
              const isActive = id === currentAgent;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setAgent(id);
                    setIsOpen(false);
                  }}
                  className={`flex items-center gap-2 w-full px-3 py-2 text-xs text-left transition-colors text-slate/70 ${
                    isActive ? "bg-slate/10 text-paper" : "hover:bg-slate/5 hover:text-paper"
                  }`}
                >
                  {AgentIcon && <AgentIcon className="w-3.5 h-3.5" />}
                  <span className="font-medium">{agent.label}</span>
                  {isActive && (
                    <span className="ml-auto text-[10px] opacity-50">active</span>
                  )}
                </button>
              );
            })}
            <div className="border-t border-slate/20 px-3 py-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSwitch}
                  onChange={(e) => setAutoSwitchPreference(e.target.checked)}
                  className="w-3 h-3 rounded accent-plum"
                />
                <span className="text-[11px] text-slate/50">Auto-switch agents</span>
              </label>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
