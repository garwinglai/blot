"use client";

import {
  DocumentTextIcon,
  ChartBarIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";

const MODE_CONFIG = {
  plan: { text: "Planning", icon: DocumentTextIcon, color: "text-slate/70" },
  analyze: { text: "Analyzing", icon: ChartBarIcon, color: "text-apricot/80" },
  execute: { text: "Setting up", icon: SparklesIcon, color: "text-plum/60" },
  build: { text: "Building ads", icon: SparklesIcon, color: "text-plum/70" },
  // Backward compat: map old agent_type values
  analyst: { text: "Analyzing", icon: ChartBarIcon, color: "text-apricot/80" },
};

/**
 * Small inline mode label shown above assistant messages.
 * Only renders for non-converse modes (converse is the default, no label needed).
 * Also handles backward compat with old agent_type metadata.
 */
export default function AgentLabel({ agentType, mode }) {
  // Prefer new mode field, fall back to old agent_type
  const resolvedMode = mode || agentType;
  if (!resolvedMode || resolvedMode === "converse" || resolvedMode === "blottie") return null;

  const config = MODE_CONFIG[resolvedMode];
  if (!config) return null;

  const Icon = config.icon;

  return (
    <div className={`flex items-center gap-1 mb-1 ${config.color}`}>
      {Icon && <Icon className="w-3 h-3" />}
      <span className="text-[11px] font-medium">{config.text}</span>
    </div>
  );
}
