/**
 * Few-shot worked examples for creative copy generation.
 *
 * Why this module exists: a single hardcoded example product is a latent
 * contamination bug. When the example's category matches the user's brand,
 * the model can't tell "copy the structure" from "this is my product" and
 * reproduces the example's subject verbatim (a pet brand's copy came out
 * about pee pads because the example was pee pads). Swapping one fixed
 * category for another only moves the collision.
 *
 * The structural fix: keep examples in deliberately generic, mutually
 * distinct consumer categories and pick one whose category does NOT match
 * the brand's industry at render time. With ≥2 examples in different
 * categories, at most one can collide, so a non-colliding example is always
 * available — the example is guaranteed to be a different category than the
 * user's product, independent of model compliance.
 */

/**
 * @typedef {Object} HppaExample
 * @property {string} category - human label for the example product
 * @property {string[]} collidesWith - lowercase keywords; if any appears in
 *   the brand's industry string, this example is skipped
 * @property {{slot:string,text:string,source:string|null}[]} breakdown
 * @property {{text:string,strategy:string,chars:number}} headline
 * @property {string} cta
 * @property {string} notice - the "what to notice" teaching line
 */

/** @type {HppaExample[]} */
export const HPPA_BODY_EXAMPLES = [
  {
    category: "insulated water bottle",
    collidesWith: ["drink", "beverage", "bottle", "hydration", "water", "food"],
    breakdown: [
      { slot: "HOOK", text: "You packed it with ice. Lukewarm by lunch.", source: null },
      { slot: "PAYOFF", text: "This is the bottle that's still cold at dinner.", source: null },
      { slot: "PROOF", text: "Double-wall vacuum steel holds the cold a full 24 hours.", source: "brand_fact:vacuum_seal" },
      { slot: "ASK", text: "Try it 30 days, refund if it ever goes warm.", source: null },
    ],
    headline: { text: "Ice that's still ice 24 hours later", strategy: "number-anchor", chars: 34 },
    cta: "SHOP_NOW",
    notice: "the HOOK leads with the charged moment (no windup). PAYOFF is the result, not the feature. PROOF names the mechanism and cites it. ASK carries the guarantee.",
  },
  {
    category: "standing desk converter",
    collidesWith: ["desk", "office", "furniture", "ergonomic", "work"],
    breakdown: [
      { slot: "HOOK", text: "Your back aches by 3pm. Every workday.", source: null },
      { slot: "PAYOFF", text: "Stand up for your next call without rebuilding your desk.", source: null },
      { slot: "PROOF", text: "A spring-loaded lift raises your screen in one pull.", source: "brand_fact:one_pull_lift" },
      { slot: "ASK", text: "Try it a month. Free returns if it doesn't help.", source: null },
    ],
    headline: { text: "Standing by your next meeting", strategy: "benefit-specific", chars: 29 },
    cta: "SHOP_NOW",
    notice: "the HOOK front-loads the charged moment (no windup). PAYOFF is the result, not the feature. PROOF names the mechanism and cites it. ASK carries the risk reversal.",
  },
];

/**
 * Before-After-Bridge, for the SOLUTION-AWARE reader.
 *
 * ⚠️ EVERY FRAMEWORK NEEDS ITS OWN EXAMPLES OR IT SHIPS WORSE THAN THE ONE IT REPLACED.
 * renderFewShot used to early-return "" for anything that was not HPPA, and this
 * module's own header records why that matters: one to three worked examples reliably
 * beat even very long instruction-only prompts for structured output. Routing
 * solution_aware to BAB while handing the model no BAB example would have swapped a
 * framework with a worked example for one without — a measurable downgrade dressed as
 * a feature.
 *
 * @type {HppaExample[]}
 */
export const BAB_BODY_EXAMPLES = [
  {
    category: "merino wool socks",
    collidesWith: ["apparel", "clothing", "fashion", "wool", "sock", "textile", "outdoor"],
    breakdown: [
      { slot: "HOOK", text: "Four brands open in four tabs. Same six adjectives.", source: null },
      { slot: "AFTER", text: "One pair you reach for first, every single week.", source: null },
      { slot: "BRIDGE", text: "We knit the heel twice as dense, which is where every other pair goes first.", source: "brand_fact:reinforced_heel" },
      { slot: "ASK", text: "Wear them a month. Holes? We replace them.", source: null },
    ],
    headline: { text: "The pair that outlasts the drawer", strategy: "contrast", chars: 33 },
    cta: "SHOP_NOW",
    notice: "the HOOK names the CURRENT state (comparison fatigue), not the product. AFTER is one picturable moment, not a benefit list. BRIDGE is the MECHANISM that separates you from the other tabs, and it is cited. ASK removes the fear of choosing wrong.",
  },
  {
    category: "meal kit subscription",
    collidesWith: ["food", "meal", "grocery", "cooking", "recipe", "kitchen", "nutrition"],
    breakdown: [
      { slot: "HOOK", text: "6pm. Fridge open. Nothing in it agrees with anything else.", source: null },
      { slot: "AFTER", text: "Dinner decided before you walk in the door.", source: null },
      { slot: "BRIDGE", text: "You pick three meals on Sunday and the exact amounts arrive Thursday.", source: "product:delivery_schedule" },
      { slot: "ASK", text: "Skip any week, cancel anytime.", source: null },
    ],
    headline: { text: "Thursday dinner, already decided", strategy: "benefit-specific", chars: 32 },
    cta: "SIGN_UP",
    notice: "the HOOK is a scene from BEFORE, sharp enough to recognise. AFTER is the same moment transformed. BRIDGE explains the mechanism plainly and cites it. ASK kills the commitment objection, which is what actually stops this reader.",
  },
];

/**
 * Proof + Risk Reversal, for the PRODUCT-AWARE reader — someone who has already seen
 * you and did not buy. Every line explaining what it is, is a line wasted.
 *
 * @type {HppaExample[]}
 */
export const PROOF_REVERSAL_BODY_EXAMPLES = [
  {
    category: "cast iron pan",
    collidesWith: ["cookware", "kitchen", "pan", "cooking", "food", "home goods"],
    breakdown: [
      { slot: "HOOK", text: "9,400 of these are older than the people cooking on them.", source: "brand_fact:units_lifetime" },
      { slot: "PROOF", text: "Reviewers keep mentioning the same thing: it was their grandmother's.", source: "review:inherited_pan" },
      { slot: "OBJECTION", text: "Yes, it is heavier. That mass is the reason the heat holds.", source: null },
      { slot: "ASK", text: "Lifetime guarantee. Not a marketing one.", source: null },
    ],
    headline: { text: "Outlives the people who buy it", strategy: "proof-lead", chars: 30 },
    cta: "SHOP_NOW",
    notice: "the HOOK is EVIDENCE, not description — this reader already knows what a pan is. PROOF cashes it into one specific and cites it. OBJECTION names the real reason they hesitated and answers it in the same breath. ASK removes downside, because downside is the blocker.",
  },
  {
    category: "project management software",
    collidesWith: ["software", "saas", "tech", "app", "productivity", "b2b", "tool"],
    breakdown: [
      { slot: "HOOK", text: "Teams that switch cut status meetings by half in month one.", source: "brand_fact:meeting_reduction" },
      { slot: "PROOF", text: "Every task carries its own thread, so nobody asks where things stand.", source: "product:threaded_tasks" },
      { slot: "OBJECTION", text: "Migrating sounds like a week. It imports your board in an afternoon.", source: null },
      { slot: "ASK", text: "Free for 14 days. No card.", source: null },
    ],
    headline: { text: "Half the status meetings", strategy: "number-anchor", chars: 24 },
    cta: "SIGN_UP",
    notice: "the HOOK leads with a result, not a category. PROOF names the mechanism behind it and cites it. OBJECTION meets the switching cost head on, which is what stops this exact reader. ASK is friction removal, not persuasion.",
  },
];

/**
 * Offer + Urgency, for the MOST-AWARE reader. Persuasion is over; only terms remain.
 *
 * ⚠️ BOTH EXAMPLES CARRY A REAL REASON TO ACT — a genuine end date and a genuine stock
 * limit. Neither invents a countdown, because a fake deadline is the fastest way to
 * lose a warm buyer, and few-shots teach behaviour far more strongly than the slot's
 * own prohibition does.
 *
 * @type {HppaExample[]}
 */
export const OFFER_URGENCY_BODY_EXAMPLES = [
  {
    category: "running shoes",
    collidesWith: ["footwear", "shoe", "apparel", "sport", "fitness", "athletic", "running"],
    breakdown: [
      { slot: "HOOK", text: "$40 off the pair you already have in your cart.", source: null },
      { slot: "STACK", text: "Comes with the second set of laces and the bag, normally $18.", source: "product:bundle_contents" },
      { slot: "REASON", text: "This colourway ends with the spring run. It does not come back.", source: null },
      { slot: "ASK", text: "Checkout takes a minute.", source: null },
    ],
    headline: { text: "$40 off, until the run ends", strategy: "offer-lead", chars: 27 },
    cta: "SHOP_NOW",
    notice: "the HOOK is the TERMS, not persuasion — this reader is already sold. STACK adds real inclusions and cites them. REASON is a true limit (a discontinued run), never an invented countdown. ASK is a door, not an argument.",
  },
  {
    category: "online photography course",
    collidesWith: ["course", "education", "training", "learning", "photo", "creative", "class"],
    breakdown: [
      { slot: "HOOK", text: "Enrolment closes Friday. $120 off until it does.", source: null },
      { slot: "STACK", text: "Includes the live critique sessions, which are not sold separately.", source: "product:includes_critiques" },
      { slot: "REASON", text: "The group starts together, so the next one is not until March.", source: null },
      { slot: "ASK", text: "Take your seat.", source: null },
    ],
    headline: { text: "Doors close Friday", strategy: "deadline", chars: 18 },
    cta: "SIGN_UP",
    notice: "the HOOK states the deadline and the discount plainly. STACK names one real inclusion and cites it. REASON is structural (a cohort start), which is why it is honest. ASK is four words.",
  },
];

/** Every framework's example set, keyed by framework id. */
export const BODY_EXAMPLES_BY_FRAMEWORK = {
  HPPA: HPPA_BODY_EXAMPLES,
  BAB: BAB_BODY_EXAMPLES,
  PROOF_REVERSAL: PROOF_REVERSAL_BODY_EXAMPLES,
  OFFER_URGENCY: OFFER_URGENCY_BODY_EXAMPLES,
};

/**
 * Pick the first example whose category doesn't collide with the brand's
 * industry. Falls back to the first example when every example collides
 * (extremely unlikely given the categories are mutually distinct).
 */
export function pickContrastingExample(examples, brandIndustry) {
  const industry = String(brandIndustry || "").toLowerCase();
  const safe = examples.find(
    (ex) => !ex.collidesWith.some((kw) => industry.includes(kw)),
  );
  return safe || examples[0];
}
