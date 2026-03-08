/**
 * Quirky thinking phrases shown while the AI is processing.
 * Organized by intent with a general fallback pool.
 */

const CAMPAIGN_PHRASES = [
  "Strategizing...",
  "Mapping your funnel...",
  "Crunching the numbers...",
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
  "Pondering...",
  "Channeling...",
  "Simmering...",
  "Percolating...",
  "Conjuring...",
  "Marinating...",
  "Noodling...",
  "Brewing...",
  "Mulling it over...",
  "Hatching ideas...",
  "Daydreaming productively...",
  "Connecting the dots...",
  "Riffing...",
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
  creative_generation: CREATIVE_PHRASES,
  image_editing: CREATIVE_PHRASES,
  performance_analysis: PERFORMANCE_PHRASES,
  plan_generation: PLAN_PHRASES,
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
