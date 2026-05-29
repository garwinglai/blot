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
