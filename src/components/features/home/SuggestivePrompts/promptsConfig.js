/**
 * Unified prompt cards shown on home page idle state.
 *
 * Slot 1 is fixed. Slots 2–4 each rotate from a pool so every visit
 * shows a balanced mix of capabilities (strategy, analysis, creative).
 */

export const UNIFIED_PROMPTS = {
  fixed: { text: "What can Blot do?", icon: "SparklesIcon" },
  pools: [
    // Strategy pool
    [
      { text: "Plan a campaign for my business", icon: "DocumentTextIcon" },
      { text: "Help me plan my first ad campaign", icon: "RocketLaunchIcon" },
      { text: "What's a good ad strategy for my product?", icon: "LightBulbIcon" },
      { text: "How should I allocate my ad budget?", icon: "CurrencyDollarIcon" },
    ],
    // Analysis pool
    [
      { text: "How are my campaigns performing?", icon: "ChartBarIcon" },
      { text: "Which campaigns should I scale or kill?", icon: "ChartBarIcon" },
      { text: "How do I improve my ad performance?", icon: "ChartBarIcon" },
    ],
    // Creative pool
    [
      { text: "Help me write compelling ad copy", icon: "PencilSquareIcon" },
      { text: "What audience should I target?", icon: "UserGroupIcon" },
      { text: "What type of ads work best for e-commerce?", icon: "LightBulbIcon" },
    ],
  ],
};
