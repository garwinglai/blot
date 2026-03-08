"use client";

import { useState } from "react";
import {
  SparklesIcon,
  DocumentTextIcon,
  LightBulbIcon,
  ChartBarIcon,
} from "@heroicons/react/24/outline";
import { AGENTS } from "@/constants/agents";
import { useAgent } from "@/contexts/AgentContext";

const ICONS = {
  SparklesIcon,
  DocumentTextIcon,
  LightBulbIcon,
  ChartBarIcon,
};

/**
 * Inline card for agent switch — two modes:
 * 1. autoSwitched=true: informational "Switched to X" notification
 * 2. autoSwitched=false: interactive prompt with Switch/Stay buttons
 */
export default function AgentSwitchCard({ suggestedAgentId, reason, autoSwitched = false, onDismiss }) {
  const { setAgent, autoSwitch, setAutoSwitchPreference } = useAgent();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || !suggestedAgentId) return null;

  const agent = AGENTS[suggestedAgentId];
  if (!agent) return null;

  const Icon = ICONS[agent.icon];

  if (autoSwitched) {
    return (
      <div className="mt-3 px-3 py-2 rounded-lg bg-slate/5">
        <div className="flex items-center gap-2">
          {Icon && <Icon className="w-3.5 h-3.5 shrink-0 text-slate/60" />}
          <p className="text-xs text-slate/60">
            Switched to <span className="font-medium text-slate/80">{agent.label}</span> — {reason?.toLowerCase()}
          </p>
        </div>
      </div>
    );
  }

  const handleSwitch = () => {
    setAgent(suggestedAgentId);
    setDismissed(true);
    onDismiss?.();
  };

  const handleStay = () => {
    setDismissed(true);
    onDismiss?.();
  };

  return (
    <div className="mt-3 p-3 rounded-lg border border-slate/20 bg-slate/5">
      <div className="flex items-start gap-2.5">
        {Icon && <Icon className="w-4 h-4 mt-0.5 shrink-0 text-slate" />}
        <div className="flex-1 min-w-0">
          <p className="text-sm text-ink">
            {reason}. Switch to <span className="font-medium">{agent.label}</span>?
          </p>
          <div className="flex items-center gap-2 mt-2.5">
            <button
              onClick={handleSwitch}
              className="px-3 py-1 text-xs font-medium text-paper bg-ink rounded-md hover:opacity-90 transition-opacity"
            >
              Switch
            </button>
            <button
              onClick={handleStay}
              className="px-3 py-1 text-xs font-medium text-slate border border-slate/30 rounded-md hover:border-slate/50 transition-colors"
            >
              Stay
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
