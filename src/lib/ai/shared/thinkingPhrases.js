/**
 * Thinking phrases shown while Blot is working.
 *
 * These are the only words on screen during the slowest part of the product, so
 * they carry real weight: a wait that feels playful is a wait people forgive.
 * The register is a sharp colleague enjoying the work — "Doodling", "Daydreaming",
 * "Wishwashing" — never an app performing whimsy at you. Present participles, one
 * or two words, no emoji, no exclamation marks.
 *
 * Every pool is long on purpose. At a 3-second cycle a slow turn shows a dozen of
 * these, and a short pool means the user watches the same four words loop, which
 * reads as a hang. Combined with the shuffle-bag picker below, a user has to sit
 * through the WHOLE pool before any phrase repeats.
 */

const CAMPAIGN_PHRASES = [
  "Strategizing...",
  "Scheming...",
  "Plotting...",
  "Mapping your funnel...",
  "Sizing your budget...",
  "Drafting the plan...",
  "Charting a course...",
  "Doing sums...",
  "Wrangling numbers...",
  "Stacking the odds...",
  "Reading the market...",
  "Pacing the spend...",
  "Picking your battles...",
  "Lining up the shot...",
  "Measuring twice...",
  "Building the case...",
  "Setting the table...",
  "Working the angles...",
];

const CREATIVE_PHRASES = [
  "Doodling...",
  "Sketching...",
  "Daydreaming...",
  "Scribbling...",
  "Mixing palettes...",
  "Chasing an idea...",
  "Cooking up concepts...",
  "Playing with shapes...",
  "Rearranging things...",
  "Squinting at it...",
  "Trying something...",
  "Riffing...",
  "Noodling...",
  "Sizing up the vibe...",
  "Reaching for the good pen...",
  "Making a mess...",
  "Tidying the mess...",
  "Finding the frame...",
  "Getting weird with it...",
  "Second-guessing the font...",
];

const PERFORMANCE_PHRASES = [
  "Analyzing patterns...",
  "Sifting the data...",
  "Decoding metrics...",
  "Spotting trends...",
  "Reading the signals...",
  "Following the money...",
  "Squinting at the numbers...",
  "Separating noise from signal...",
  "Checking the math...",
  "Pulling the thread...",
  "Comparing notes...",
  "Looking for the catch...",
  "Digging deeper...",
  "Sanity-checking...",
  "Cross-referencing...",
  "Zooming out...",
  "Zooming back in...",
  "Interrogating the data...",
];

const GENERAL_PHRASES = [
  "Wishwashing...",
  "Daydreaming...",
  "Doodling...",
  "Noodling...",
  "Percolating...",
  "Ruminating...",
  "Marinating...",
  "Pondering...",
  "Mulling it over...",
  "Cogitating...",
  "Woolgathering...",
  "Thinking it through...",
  "Working through it...",
  "Turning this over...",
  "Chewing on it...",
  "Sleeping on it (briefly)...",
  "Connecting the dots...",
  "Piecing it together...",
  "Following a thread...",
  "Stepping back...",
  "Weighing the trade-offs...",
  "Running the numbers...",
  "Consulting the vibes...",
  "Rummaging around...",
  "Scratching my chin...",
  "Tapping a pencil...",
  "Rifling through notes...",
  "Warming up...",
  "Getting my bearings...",
  "Untangling this...",
  "Rolling it around...",
  "Poking at it...",
  "Loitering thoughtfully...",
  "Staring into the middle distance...",
  "Hmm...",
  "One sec...",
  "Almost there...",
];

export const PLAN_PHRASES = [
  "Analyzing your market...",
  "Sizing the opportunity...",
  "Computing campaign structure...",
  "Crafting ad copy...",
  "Calculating success targets...",
  "Mapping your budget allocation...",
  "Building creative direction...",
  "Designing your ad strategy...",
  "Choosing your audiences...",
  "Setting the guardrails...",
  "Doing the arithmetic...",
  "Pressure-testing the plan...",
  "Naming the ad sets...",
  "Balancing the spend...",
  "Reviewing your plan...",
  "Tightening the brief...",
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

/**
 * Random phrase, WITHOUT repeats until the pool is exhausted.
 *
 * Plain `Math.random()` picking is what makes a long list feel short: over ten
 * draws from a 37-phrase pool there is a ~75% chance of seeing at least one
 * phrase twice, and a repeat inside a single wait reads as "it's stuck" no matter
 * how many phrases exist behind it. A shuffle bag — draw without replacement,
 * reshuffle when empty — makes the guarantee the user actually notices: you will
 * not see the same words twice in one sitting.
 *
 * One bag per pool, module-scoped. On the client that is per tab, which is the
 * right lifetime: the run only resets on reload.
 */
const bags = new Map();

function drawFrom(pool) {
  if (!pool?.length) return null;
  let bag = bags.get(pool);
  if (!bag) {
    bag = { queue: [], last: null };
    bags.set(pool, bag);
  }
  if (bag.queue.length === 0) {
    bag.queue = shuffle(pool);
    // The one place a shuffle bag can still repeat: the phrase that emptied the
    // last bag landing first out of the new one. Rotate it to the back.
    if (bag.queue.length > 1 && bag.queue[bag.queue.length - 1] === bag.last) {
      bag.queue.unshift(bag.queue.pop());
    }
  }
  bag.last = bag.queue.pop();
  return bag.last;
}

/** Fisher-Yates on a copy — the source pools are exported and must not be mutated. */
function shuffle(pool) {
  const out = [...pool];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Pick a thinking phrase, preferring intent-specific ones when available. */
export function pickThinkingPhrase(intent) {
  return drawFrom(INTENT_MAP[intent] || GENERAL_PHRASES);
}

/** Pick from an explicit pool (the client cycler, which chooses its own). */
export function pickFromPool(pool) {
  return drawFrom(pool);
}
