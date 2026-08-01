/**
 * Thinking phrases shown while the AI is processing. Plain and task-grounded,
 * the way a colleague sounds while they work, not an app performing whimsy.
 * Organized by intent with a general fallback pool.
 */

const CAMPAIGN_PHRASES = [
  "Strategizing...",
  "Mapping your funnel...",
  "Sizing your budget...",
  "Drafting the plan...",
  "Plotting your reach...",
];

const CREATIVE_PHRASES = [
  "Envisioning...",
  "Sketching ideas...",
  "Mixing palettes...",
  "Composing your look...",
  "Cooking up concepts...",
];

const PERFORMANCE_PHRASES = [
  "Analyzing patterns...",
  "Sifting through data...",
  "Decoding metrics...",
  "Spotting trends...",
  "Reading the signals...",
];

const GENERAL_PHRASES = [
  "Thinking it through...",
  "Working through it...",
  "Mulling it over...",
  "Running the numbers...",
  "Pulling this together...",
  "Connecting the dots...",
  "Considering the possibilities...",
  "Weighing the options...",
  "Weighing the trade-offs...",
  "Deep in thought...",
  "Piecing it together...",
  "Putting it all together...",
  "Let me think about this...",
  "Hmm, interesting...",
  "Turning this over...",
  "Following a thread...",
  "Stepping back to think...",
  "This is a good question...",
  "One sec...",
  "Almost there...",
  "Give me a moment...",
];

export const PLAN_PHRASES = [
  "Analyzing your market...",
  "Computing campaign structure...",
  "Crafting ad copy...",
  "Calculating success targets...",
  "Mapping your budget allocation...",
  "Building creative direction...",
  "Designing your ad strategy...",
  "Reviewing your plan...",
];

const INTENT_MAP = {
  campaign_creation: CAMPAIGN_PHRASES,
  campaign_modification: CAMPAIGN_PHRASES,
  performance_analysis: PERFORMANCE_PHRASES,
  plan_generation: PLAN_PHRASES,
  // Mode-based keys (unified agent)
  plan: PLAN_PHRASES,
  analyze: PERFORMANCE_PHRASES,
  execute: CAMPAIGN_PHRASES,
  converse: GENERAL_PHRASES,
};

export const ALL_PHRASES = [
  ...CAMPAIGN_PHRASES,
  ...CREATIVE_PHRASES,
  ...PERFORMANCE_PHRASES,
  ...GENERAL_PHRASES,
];

/** Pick a random thinking phrase, preferring intent-specific ones when available. */
export function pickThinkingPhrase(intent) {
  const pool = INTENT_MAP[intent] || GENERAL_PHRASES;
  return pool[Math.floor(Math.random() * pool.length)];
}
