/**
 * Per-agent prompt cards shown on home page idle state (2x2 grid).
 *
 * Slot 1 is fixed per agent.
 * Slots 2–4 each rotate from a pool so every visit shows a balanced
 * mix of the agent's capabilities.
 */

// ── Agent Blot (execution agent — default) ──────────────────────────

const BLOTTIE_PROMPTS = {
  fixed: { text: "What can Blot do?", icon: "SparklesIcon" },
  pools: [
    [
      { text: "What's a good ad strategy for my product?", icon: "LightBulbIcon" },
      { text: "How do I improve my ad performance?", icon: "ChartBarIcon" },
      { text: "What type of ads work best for e-commerce?", icon: "LightBulbIcon" },
    ],
    [
      { text: "Remove background from my image", icon: "PhotoIcon" },
      { text: "Add a bogo text to my add on the left hand side", icon: "PhotoIcon" },
      { text: "Turn my product photo into a sale ad for 60% off", icon: "PhotoIcon" },
    ],
    [
      { text: "Help me write compelling ad copy", icon: "PencilSquareIcon" },
      { text: "Analyze my brand's visual identity", icon: "SparklesIcon" },
      { text: "What audience should I target?", icon: "UserGroupIcon" },
    ],
  ],
};

// ── Planner Blot (strategy + planning) ──────────────────────────────

const PLAN_PROMPTS = {
  fixed: { text: "Plan a campaign for my business", icon: "DocumentTextIcon" },
  pools: [
    [
      { text: "Help me plan my first ad campaign", icon: "RocketLaunchIcon" },
      { text: "Should I run awareness or conversion ads?", icon: "LightBulbIcon" },
      { text: "Plan a product launch campaign", icon: "RocketLaunchIcon" },
      { text: "Build a testing strategy for my ads", icon: "RocketLaunchIcon" },
    ],
    [
      { text: "How should I allocate my ad budget?", icon: "CurrencyDollarIcon" },
      { text: "What should my campaign structure look like?", icon: "DocumentTextIcon" },
      { text: "What's a good starting budget for my niche?", icon: "CurrencyDollarIcon" },
      { text: "Map out my ad funnel", icon: "DocumentTextIcon" },
    ],
    [
      { text: "What audience targeting should I use?", icon: "UserGroupIcon" },
      { text: "Create a 30-day ad testing plan", icon: "CalendarIcon" },
      { text: "What creative strategy works for my industry?", icon: "PencilSquareIcon" },
      { text: "What creatives do I need for launch?", icon: "PhotoIcon" },
    ],
  ],
};

// ── Analyst Blot ────────────────────────────────────────────────────

const ANALYST_PROMPTS = {
  fixed: { text: "How are my campaigns performing?", icon: "ChartBarIcon" },
  pools: [
    [
      { text: "Which campaigns should I scale or kill?", icon: "ChartBarIcon" },
      { text: "What's my best-performing ad set?", icon: "ChartBarIcon" },
      { text: "Show me my top ads by ROAS", icon: "ChartBarIcon" },
    ],
    [
      { text: "How does my performance compare to benchmarks?", icon: "ChartBarIcon" },
      { text: "What's my cost per result trending at?", icon: "CurrencyDollarIcon" },
      { text: "Am I still in the learning phase?", icon: "LightBulbIcon" },
    ],
    [
      { text: "What should I improve in my campaigns?", icon: "PencilSquareIcon" },
      { text: "Where is my ad spend being wasted?", icon: "CurrencyDollarIcon" },
      { text: "Give me a weekly performance summary", icon: "DocumentTextIcon" },
    ],
  ],
};

// ── Export ───────────────────────────────────────────────────────────

export const AGENT_PROMPTS = {
  blottie: BLOTTIE_PROMPTS,
  plan: PLAN_PROMPTS,
  analyst: ANALYST_PROMPTS,
};

// Backward compat — kept for any imports expecting the old shape
export const FIXED_CARD = BLOTTIE_PROMPTS.fixed;
export const ROTATING_POOLS = BLOTTIE_PROMPTS.pools;
