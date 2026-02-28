/**
 * Prompt cards shown on home page idle state (2x2 grid).
 *
 * Slot 1 is fixed ("What can Blot do?").
 * Slots 2–4 each rotate from a pool so every visit shows a balanced
 * mix of Blot's capabilities: launch, analyse, create/strategise.
 */

export const FIXED_CARD = {
  text: "What can Blot do?",
  icon: "SparklesIcon",
};

export const ROTATING_POOLS = [
  // Slot 2 — Campaign launch
  [
    { text: "Launch my first Meta ad campaign", icon: "RocketLaunchIcon" },
    { text: "Create a campaign for my business", icon: "RocketLaunchIcon" },
    { text: "Start running ads on Instagram & Facebook", icon: "RocketLaunchIcon" },
  ],
  // Slot 3 — Performance & insights
  [
    { text: "Review how my ads are performing", icon: "ChartBarIcon" },
    { text: "Which of my campaigns is doing best?", icon: "ChartBarIcon" },
    { text: "Show me where my ad spend is going", icon: "ChartBarIcon" },
  ],
  // Slot 4 — Creative & strategy
  [
    { text: "Help me write my first ad", icon: "PencilSquareIcon" },
    { text: "Help me figure out my ad budget", icon: "CurrencyDollarIcon" },
    { text: "What audience should I target?", icon: "UserGroupIcon" },
    { text: "Help me create images for my ads", icon: "PhotoIcon" },
  ],
];
