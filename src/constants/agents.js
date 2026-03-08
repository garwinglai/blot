/**
 * Agent definitions for multi-agent chat system.
 * Each agent has a distinct role, icon, and color.
 */

export const AGENTS = {
  blottie: {
    id: "blottie",
    label: "Agent Blot",
    shortLabel: "Agent Blot",
    icon: "SparklesIcon",
    color: "plum",
    greeting: "What can I help you with",
  },
  plan: {
    id: "plan",
    label: "Planner Blot",
    shortLabel: "Planner Blot",
    icon: "DocumentTextIcon",
    color: "paper",
    greeting: "What should we plan or strategize on",
  },
  analyst: {
    id: "analyst",
    label: "Analyst Blot",
    shortLabel: "Analyst Blot",
    icon: "ChartBarIcon",
    color: "apricot",
    greeting: "Let's review your performance",
  },
};

export const AGENT_ORDER = ["blottie", "plan", "analyst"];
export const DEFAULT_AGENT = "blottie";
