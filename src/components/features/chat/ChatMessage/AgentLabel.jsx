"use client";

import {
  SparklesIcon,
  DocumentTextIcon,
  LightBulbIcon,
  ChartBarIcon,
} from "@heroicons/react/24/outline";
import { AGENTS } from "@/constants/agents";

const ICONS = {
  SparklesIcon,
  DocumentTextIcon,
  LightBulbIcon,
  ChartBarIcon,
};

const COLOR_CLASSES = {
  plum: "text-plum/60",
  paper: "text-paper/60",
  apricot: "text-apricot/80",
};

/**
 * Small inline agent label shown above assistant messages.
 * Only renders for non-blottie agents (blottie is the default, no label needed).
 */
export default function AgentLabel({ agentType }) {
  if (!agentType || agentType === "blottie") return null;

  const agent = AGENTS[agentType];
  if (!agent) return null;

  const Icon = ICONS[agent.icon];
  const colorClass = COLOR_CLASSES[agent.color] || "text-slate/50";

  return (
    <div className={`flex items-center gap-1 mb-1 ${colorClass}`}>
      {Icon && <Icon className="w-3 h-3" />}
      <span className="text-[11px] font-medium">{agent.label}</span>
    </div>
  );
}
